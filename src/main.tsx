import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
// KaTeX 的排版样式（R-37）。字体走 unicode-range 按需加载：文档里没有公式时
// 一个字体文件都不会被请求；有公式时也只取用到的那几个子集（离线可用，NFR-02）。
import "katex/dist/katex.min.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
