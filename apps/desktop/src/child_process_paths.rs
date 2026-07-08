use std::path::PathBuf;

pub fn normalize_child_process_path(path: PathBuf) -> PathBuf {
    let normalized = path.canonicalize().unwrap_or(path);
    strip_windows_verbatim_prefix(normalized)
}

fn strip_windows_verbatim_prefix(path: PathBuf) -> PathBuf {
    let path_text = path.to_string_lossy();
    if let Some(rest) = path_text.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = path_text.strip_prefix(r"\\?\") {
        return PathBuf::from(rest);
    }
    path
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_windows_drive_verbatim_prefix_for_node_arguments() {
        let path = PathBuf::from(r"\\?\D:\搞图鸭\搞图鸭2\搞图鸭\ai-studio\server.js");

        let normalized = strip_windows_verbatim_prefix(path);

        assert_eq!(
            normalized,
            PathBuf::from(r"D:\搞图鸭\搞图鸭2\搞图鸭\ai-studio\server.js")
        );
    }

    #[test]
    fn strips_windows_unc_verbatim_prefix_for_node_arguments() {
        let path = PathBuf::from(r"\\?\UNC\nas\share\搞图鸭\ai-studio\server.js");

        let normalized = strip_windows_verbatim_prefix(path);

        assert_eq!(
            normalized,
            PathBuf::from(r"\\nas\share\搞图鸭\ai-studio\server.js")
        );
    }

    #[test]
    fn keeps_regular_paths_unchanged() {
        let path = PathBuf::from(r"D:\搞图鸭\ai-studio\server.js");

        let normalized = strip_windows_verbatim_prefix(path.clone());

        assert_eq!(normalized, path);
    }
}
