// 模块版在本地写入 exports/，静态站点及单文件版使用浏览器下载。
export async function saveExport(name, blob) {
  if (['localhost', '127.0.0.1'].includes(location.hostname) && location.pathname.startsWith('/web/')) {
    try {
      const response = await fetch('/api/save?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
      if (response.ok) return name;
    } catch { /* 改用浏览器下载 */ }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return name;
}
