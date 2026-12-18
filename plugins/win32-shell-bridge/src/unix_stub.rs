use serde_json::{json, Value};

pub fn capabilities() -> Value {
    json!({
        "shellThumbnails": false,
        "nativeContextMenu": false,
        "recycleBin": false,
        "ntfsAcl": false,
        "wslDiscovery": false,
        "propertiesDialog": false,
        "namedPipe": false
    })
}
