// Shopify 隐私横幅会在页面里 POST /api/<version>/graphql.json。开着店面密码的店铺在响应里下发
// 新的 _shopify_essential，`shopify theme dev` 的代理（CLI 5.2.9 源码确认）用它覆盖自己已通过
// 密码的会话，此后整站跳转 /password。这里只在 dev Mixer 里拦下同源的 consentManagement 请求，
// 返回 503 让横幅按「服务不可用」处理；主题自己的 Storefront API 请求不受影响。
// 必须是同步内联脚本：横幅由 Shopify 异步加载，module script 执行得太晚。
const GUARD = `(() => {
  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (
        url.origin === location.origin &&
        /^\\/api\\/[^/]+\\/graphql\\.json$/.test(url.pathname) &&
        typeof init?.body === "string" &&
        init.body.includes("consentManagement")
      ) {
        return Promise.resolve(new Response(null, { status: 503 }));
      }
    } catch {}
    return nativeFetch.apply(this, arguments);
  };
})();`;

export function consentGuardTag(): string {
  return `<script>\n${GUARD}\n</script>`;
}
