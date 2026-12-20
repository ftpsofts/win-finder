# PDF Password and Security Tools

[Back to README](../../README.md)

Unlock encrypted PDFs directly inside Quick Look and manage AES-256 password protection without leaving WinFinder.

```mermaid
flowchart LR
    PDF["PDF file"]
    QL["Quick Look (Space)<br/>Password prompt → unlocked preview"]
    Sec["PDF Password / Security<br/>Set · Change · Remove AES-256"]
    Copy["Save as copy or replace"]

    PDF --> QL
    PDF --> Sec --> Copy
```

## Opening Locked PDFs

1. Select a password-protected `.pdf` file and press <kbd>Space</kbd> for Quick Look.
2. When prompted, enter the PDF password.
3. WinFinder decrypts the preview in memory so you can read the file without modifying the original on disk.

## Setting, Changing, or Removing Passwords

1. Right-click a `.pdf` file and choose **PDF Password / Security**.
2. Choose an action:
   - **Set or change password:** Protect the document with **AES-256** encryption and configure open/owner passwords.
   - **Permissions:** Choose whether readers are allowed to **Print**, **Copy**, **Modify**, or **Annotate**.
   - **Remove password:** Supply the current password to save an unlocked copy.
3. Save as a copy to keep your original file untouched.
