/** The shortest folder that tells tabs with the same file name apart. */
export function tabFolders(paths: readonly string[]): Map<string, string> {
  const named = new Map<string, string[]>();
  for (const path of paths) {
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    named.set(name, [...(named.get(name) ?? []), path]);
  }
  const folders = new Map<string, string>();
  for (const same of named.values()) {
    if (same.length < 2) continue;
    const parts = same.map((path) => path.split("/").slice(0, -1));
    same.forEach((path, index) => {
      const own = parts[index];
      let count = 1;
      const ending = () => own.slice(-count).join("/");
      while (
        count < own.length &&
        parts.some(
          (other, at) =>
            at !== index && other.slice(-count).join("/") === ending(),
        )
      )
        count++;
      folders.set(path, own.length ? ending() : "Vault");
    });
  }
  return folders;
}
