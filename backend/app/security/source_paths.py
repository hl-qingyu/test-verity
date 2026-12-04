"""Path exclusions shared by every code source listing, selection and AI input."""


def safe_path(path):
    parts = path.replace("\\", "/").split("/")
    excluded = {
        ".git",
        ".svn",
        ".hg",
        "node_modules",
        ".venv",
        "venv",
        "target",
        "build",
        "dist",
        "__pycache__",
        ".next",
        ".nuxt",
        ".idea",
        ".vscode",
        ".ssh",
        ".aws",
        ".azure",
        "coverage",
        ".codex",
        ".npmrc",
        ".pypirc",
        ".netrc",
        ".git-credentials",
        "credentials",
        "credentials.json",
        "secrets.json",
        "secrets.yaml",
        "secrets.yml",
    }
    return (
        bool(path)
        and not any(p in {"", ".", ".."} or p.lower() in excluded for p in parts)
        and ":" not in path
        and not any(ord(c) < 32 for c in path)
        and not any(p.lower().startswith(".env") for p in parts)
        and not any(
            p.lower().split(".")[0] in {"id_rsa", "id_dsa", "id_ecdsa", "id_ed25519"} for p in parts
        )
        and not path.lower().endswith(
            (
                ".pem",
                ".key",
                ".p12",
                ".pfx",
                ".keystore",
                ".jks",
                ".log",
                ".zip",
                ".tar",
                ".gz",
                ".7z",
                ".exe",
                ".dll",
                ".so",
                ".png",
                ".jpg",
                ".jpeg",
                ".gif",
                ".webp",
                ".pdf",
                ".mp4",
                ".mp3",
                ".woff",
                ".woff2",
                ".ttf",
                ".ico",
            )
        )
    )
