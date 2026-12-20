use crate::types::{join_remote_path, FtpEntry};
use chrono::{NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};

/// Parses an FTP MLSD line (RFC 3659) into an `FtpEntry`, ignoring `.` and `..`.
pub fn parse_mlsd_line(dir: &str, line: &str) -> Option<FtpEntry> {
    let line = line.trim_end_matches(&['\r', '\n'][..]);
    let (facts_str, name_part) = line.split_once(' ')?;
    let name = name_part.to_string();
    if name.is_empty() || name == "." || name == ".." {
        return None;
    }

    let mut is_dir = false;
    let mut is_symlink = false;
    let mut size_bytes = 0u64;
    let mut modified_unix_ms = None;
    let mut permissions_octal = None;
    let mut permissions_text = None;
    let mut owner = None;
    let mut group = None;

    for token in facts_str.split(';') {
        if token.is_empty() {
            continue;
        }
        let Some((k, v)) = token.split_once('=') else {
            continue;
        };
        match k.to_ascii_lowercase().as_str() {
            "type" => match v.to_ascii_lowercase().as_str() {
                "dir" | "cdir" | "pdir" => is_dir = true,
                "os.unix=symlink" => is_symlink = true,
                t if t.starts_with("os.unix=slink") => is_symlink = true,
                _ => {}
            },
            "size" => size_bytes = v.parse().unwrap_or(0),
            "modify" => modified_unix_ms = parse_mlsd_timestamp(v),
            "unix.mode" => {
                permissions_octal = Some(v.to_string());
                if let Ok(mode) = u32::from_str_radix(v, 8) {
                    permissions_text = Some(format_unix_mode(mode, is_dir, is_symlink));
                }
            }
            "unix.owner" | "unix.ownername" => owner = Some(v.to_string()),
            "unix.group" | "unix.groupname" => group = Some(v.to_string()),
            "perm" => {
                if permissions_text.is_none() {
                    permissions_text = Some(v.to_string());
                }
            }
            _ => {}
        }
    }

    // Filter out current/parent pseudo-entries reported by some servers even with different names.
    if facts_str
        .split(';')
        .any(|t| t.eq_ignore_ascii_case("type=cdir") || t.eq_ignore_ascii_case("type=pdir"))
    {
        return None;
    }

    Some(FtpEntry {
        path: join_remote_path(dir, &name),
        name,
        is_dir,
        is_symlink,
        symlink_target: None,
        size_bytes: if is_dir { 0 } else { size_bytes },
        modified_unix_ms,
        permissions_octal,
        permissions_text,
        owner,
        group,
    })
}

/// Parses an FTP `LIST` line supporting Unix (`drwxr-xr-x ...`), DOS/IIS (`12-20-26 10:30AM ...`),
/// and falls back cleanly on unknown formats without panicking.
pub fn parse_list_line(dir: &str, line: &str) -> Option<FtpEntry> {
    let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
    if trimmed.is_empty() || trimmed.to_ascii_lowercase().starts_with("total ") {
        return None;
    }
    if let Some(entry) = parse_unix_list_line(dir, trimmed) {
        return Some(entry);
    }
    parse_dos_list_line(dir, trimmed)
}

fn parse_unix_list_line(dir: &str, line: &str) -> Option<FtpEntry> {
    let first = line.as_bytes().first()?;
    if !matches!(first, b'-' | b'd' | b'l' | b'b' | b'c' | b'p' | b's') || line.len() < 10 {
        return None;
    }
    let perm_bytes = &line.as_bytes()[..10];
    if !perm_bytes[1..].iter().all(|b| {
        matches!(
            b,
            b'r' | b'w' | b'x' | b'-' | b's' | b'S' | b't' | b'T'
        )
    }) {
        return None;
    }

    let perms = String::from_utf8_lossy(perm_bytes).to_string();
    let is_dir = *first == b'd';
    let is_symlink = *first == b'l';
    let octal = unix_perm_str_to_octal(&perms);

    // Tokenize only the first 8 whitespace-separated fields so filenames with spaces survive intact.
    let mut rest = line;
    let mut fields = Vec::with_capacity(8);
    for _ in 0..8 {
        rest = rest.trim_start();
        let end = rest.find(char::is_whitespace)?;
        fields.push(&rest[..end]);
        rest = &rest[end..];
    }
    let raw_name = rest.strip_prefix(' ').unwrap_or(rest.trim_start());
    if raw_name.is_empty() {
        return None;
    }

    let (name, symlink_target) = if is_symlink {
        if let Some((n, target)) = raw_name.split_once(" -> ") {
            (n.to_string(), Some(target.to_string()))
        } else {
            (raw_name.to_string(), None)
        }
    } else {
        (raw_name.to_string(), None)
    };

    if name == "." || name == ".." {
        return None;
    }

    let owner = Some(fields[2].to_string());
    let group = Some(fields[3].to_string());
    let size_bytes = fields[4].parse::<u64>().unwrap_or(0);
    let modified_unix_ms = parse_unix_date(fields[5], fields[6], fields[7]);

    Some(FtpEntry {
        path: join_remote_path(dir, &name),
        name,
        is_dir,
        is_symlink,
        symlink_target,
        size_bytes: if is_dir { 0 } else { size_bytes },
        modified_unix_ms,
        permissions_octal: Some(octal),
        permissions_text: Some(perms),
        owner,
        group,
    })
}

fn parse_dos_list_line(dir: &str, line: &str) -> Option<FtpEntry> {
    // Format: "12-20-26  10:30AM       <DIR>          My Folder"
    // Or:     "12-20-2026  10:30AM               12345 report file.pdf"
    let mut rest = line.trim_start();
    let date_end = rest.find(char::is_whitespace)?;
    let date_str = &rest[..date_end];
    if !date_str.contains('-') && !date_str.contains('/') {
        return None;
    }
    rest = rest[date_end..].trim_start();
    let time_end = rest.find(char::is_whitespace)?;
    let time_str = &rest[..time_end];
    rest = rest[time_end..].trim_start();
    let size_end = rest.find(char::is_whitespace)?;
    let size_or_dir = &rest[..size_end];
    let name = rest[size_end..].trim_start().to_string();
    if name.is_empty() || name == "." || name == ".." {
        return None;
    }
    let is_dir = size_or_dir.eq_ignore_ascii_case("<DIR>");
    let size_bytes = if is_dir {
        0
    } else {
        size_or_dir.parse::<u64>().ok()?
    };
    let modified_unix_ms = parse_dos_date(date_str, time_str);
    Some(FtpEntry {
        path: join_remote_path(dir, &name),
        name,
        is_dir,
        is_symlink: false,
        symlink_target: None,
        size_bytes,
        modified_unix_ms,
        permissions_octal: None,
        permissions_text: None,
        owner: None,
        group: None,
    })
}

fn parse_mlsd_timestamp(raw: &str) -> Option<i64> {
    if raw.len() < 14 {
        return None;
    }
    let dt = NaiveDateTime::parse_from_str(&raw[..14], "%Y%m%d%H%M%S").ok()?;
    Some(Utc.from_utc_datetime(&dt).timestamp_millis())
}

fn parse_unix_date(month_str: &str, day_str: &str, year_or_time: &str) -> Option<i64> {
    let month = match month_str.to_ascii_lowercase().as_str() {
        "jan" => 1,
        "feb" => 2,
        "mar" => 3,
        "apr" => 4,
        "may" => 5,
        "jun" => 6,
        "jul" => 7,
        "aug" => 8,
        "sep" => 9,
        "oct" => 10,
        "nov" => 11,
        "dec" => 12,
        _ => return None,
    };
    let day: u32 = day_str.parse().ok()?;
    let now = Utc::now();
    if year_or_time.contains(':') {
        let time = NaiveTime::parse_from_str(year_or_time, "%H:%M").ok()?;
        let mut year = chrono::Datelike::year(&now);
        let candidate = NaiveDate::from_ymd_opt(year, month, day)?.and_time(time);
        let dt = Utc.from_utc_datetime(&candidate);
        // If timestamp looks > 2 days in the future, it belongs to the previous year.
        if dt > now + chrono::Duration::days(2) {
            year -= 1;
            let prev = NaiveDate::from_ymd_opt(year, month, day)?.and_time(time);
            return Some(Utc.from_utc_datetime(&prev).timestamp_millis());
        }
        Some(dt.timestamp_millis())
    } else {
        let year: i32 = year_or_time.parse().ok()?;
        let date = NaiveDate::from_ymd_opt(year, month, day)?;
        let dt = date.and_hms_opt(0, 0, 0)?;
        Some(Utc.from_utc_datetime(&dt).timestamp_millis())
    }
}

fn parse_dos_date(date_str: &str, time_str: &str) -> Option<i64> {
    let sep = if date_str.contains('-') { '-' } else { '/' };
    let parts: Vec<&str> = date_str.split(sep).collect();
    if parts.len() != 3 {
        return None;
    }
    let m: u32 = parts[0].parse().ok()?;
    let d: u32 = parts[1].parse().ok()?;
    let mut y: i32 = parts[2].parse().ok()?;
    if y < 100 {
        y += if y >= 70 { 1900 } else { 2000 };
    }
    let date = NaiveDate::from_ymd_opt(y, m, d)?;
    let time = NaiveTime::parse_from_str(&time_str.to_ascii_uppercase(), "%I:%M%p")
        .or_else(|_| NaiveTime::parse_from_str(time_str, "%H:%M"))
        .unwrap_or_else(|_| NaiveTime::from_hms_opt(0, 0, 0).unwrap());
    Some(Utc.from_utc_datetime(&date.and_time(time)).timestamp_millis())
}

fn unix_perm_str_to_octal(perms: &str) -> String {
    let b = perms.as_bytes();
    if b.len() < 10 {
        return "0644".to_string();
    }
    let mut mode = 0u32;
    if b[1] == b'r' { mode |= 0o400; }
    if b[2] == b'w' { mode |= 0o200; }
    if matches!(b[3], b'x' | b's') { mode |= 0o100; }
    if matches!(b[3], b's' | b'S') { mode |= 0o4000; }
    if b[4] == b'r' { mode |= 0o040; }
    if b[5] == b'w' { mode |= 0o020; }
    if matches!(b[6], b'x' | b's') { mode |= 0o010; }
    if matches!(b[6], b's' | b'S') { mode |= 0o2000; }
    if b[7] == b'r' { mode |= 0o004; }
    if b[8] == b'w' { mode |= 0o002; }
    if matches!(b[9], b'x' | b't') { mode |= 0o001; }
    if matches!(b[9], b't' | b'T') { mode |= 0o1000; }
    format!("{mode:04o}")
}

fn format_unix_mode(mode: u32, is_dir: bool, is_symlink: bool) -> String {
    let lead = if is_symlink {
        'l'
    } else if is_dir {
        'd'
    } else {
        '-'
    };
    let bit = |mask: u32, ch: char| if mode & mask != 0 { ch } else { '-' };
    format!(
        "{}{}{}{}{}{}{}{}{}{}",
        lead,
        bit(0o400, 'r'),
        bit(0o200, 'w'),
        bit(0o100, 'x'),
        bit(0o040, 'r'),
        bit(0o020, 'w'),
        bit(0o010, 'x'),
        bit(0o004, 'r'),
        bit(0o002, 'w'),
        bit(0o001, 'x'),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_mlsd_facts_and_spaces() {
        let line = "type=file;size=4096;modify=20261215143022;unix.mode=0644;unix.owner=deploy;unix.group=www; my report.pdf";
        let entry = parse_mlsd_line("/var/www", line).expect("mlsd entry");
        assert_eq!(entry.name, "my report.pdf");
        assert_eq!(entry.path, "/var/www/my report.pdf");
        assert!(!entry.is_dir);
        assert_eq!(entry.size_bytes, 4096);
        assert_eq!(entry.permissions_octal.as_deref(), Some("0644"));
        assert_eq!(entry.permissions_text.as_deref(), Some("-rw-r--r--"));
        assert_eq!(entry.owner.as_deref(), Some("deploy"));
        assert!(entry.modified_unix_ms.is_some());
        assert!(parse_mlsd_line("/", "type=cdir;modify=20261215143022; .").is_none());
    }

    #[test]
    fn parses_unix_list_with_spaces_and_symlinks() {
        let dir_line = "drwxr-xr-x 4 root root 4096 Dec 10 2025 My Projects";
        let d = parse_list_line("/", dir_line).expect("dir entry");
        assert!(d.is_dir);
        assert_eq!(d.name, "My Projects");
        assert_eq!(d.permissions_octal.as_deref(), Some("0755"));

        let link_line = "lrwxrwxrwx 1 user group 11 Dec 01 12:00 current -> release-1.2";
        let l = parse_list_line("/app", link_line).expect("symlink entry");
        assert!(l.is_symlink);
        assert_eq!(l.name, "current");
        assert_eq!(l.symlink_target.as_deref(), Some("release-1.2"));
    }

    #[test]
    fn parses_dos_list_lines() {
        let d = parse_list_line("/", "12-20-26  10:30AM       <DIR>          Game Saves").unwrap();
        assert!(d.is_dir);
        assert_eq!(d.name, "Game Saves");

        let f = parse_list_line("/pub", "01-05-2025  08:15PM               98765 setup v2.zip").unwrap();
        assert!(!f.is_dir);
        assert_eq!(f.size_bytes, 98765);
        assert_eq!(f.name, "setup v2.zip");
    }
}
