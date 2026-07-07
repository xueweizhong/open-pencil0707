export function nextBlankDesignFileName(existingNames, baseName = "未命名设计") {
  const normalizedExistingNames = new Set(
    existingNames.map((name) => name.trim().toLowerCase()).filter(Boolean),
  );

  const firstName = `${baseName}.fig`;
  if (!normalizedExistingNames.has(firstName.toLowerCase())) {
    return firstName;
  }

  for (let index = 2; index < 10000; index += 1) {
    const candidate = `${baseName} ${index}.fig`;
    if (!normalizedExistingNames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return `${baseName} ${Date.now()}.fig`;
}

export function joinLocalPath(rootPath, fileName) {
  const separator = rootPath.includes("\\") ? "\\" : "/";
  return `${rootPath.replace(/[\\/]+$/, "")}${separator}${fileName}`;
}
