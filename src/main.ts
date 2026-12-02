import { bootstrapApp } from './ui/app';

bootstrapApp().catch((e) => {
  console.error(e);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<div style="padding:40px;font-family:sans-serif;color:#b91c1c">启动失败：${String(e)}</div>`;
  }
});
