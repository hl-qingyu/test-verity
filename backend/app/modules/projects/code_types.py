def code_directories(paths):
    return {parent for path in paths for parent in parent_directories(path)}


def parent_directories(path):
    while "/" in path:
        path = path.rsplit("/", 1)[0]
        yield path


def configured_code_type(path, directory_types):
    return next(
        (
            directory_types[parent]
            for parent in parent_directories(path)
            if parent in directory_types
        ),
        None,
    )


def single_code_type(repository_kind: str) -> str:
    return "OTHER" if repository_kind == "FULLSTACK" else repository_kind
