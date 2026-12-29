// 工厂 shopifyTheme(options) 的公开选项。
export interface ShopifyThemeOptions {
  /** 直接运行 Vite 时必填；可传相对当前工作目录或绝对路径；Theme Run CLI 会通过私有上下文提供 */
  themePath?: string;
  /** Vite root 内的入口（可传 root 相对路径或绝对路径，必填） */
  entry: string;
  /**
   * Generate Liquid icon snippets from this Theme Target's shopify.icons.json; default false.
   * Install each selected @iconify-json/<collection> package in the consuming project.
   *
   * @example
   * // Vite: shopifyTheme({ entry: "src/main.ts", icons: true })
   * // <theme>/shopify.icons.json:
   * // { "lucide": ["search", "shopping-cart"], "tabler": ["truck"] }
   * // Liquid: {% render 'icon-lucide-search', size: 20, stroke_width: 1.5 %}
   *
   * Snippets use a square size (default 24), preserve the source viewBox, and inherit
   * currentColor. stroke_width overrides source strokes; filled paths have no adjustable
   * stroke. Only monochrome icons are accepted. Optional class is HTML-escaped.
   * Commit generated snippets with the theme; edit the selection instead of the output.
   * An empty object clears managed icons; a missing/invalid file leaves existing output intact.
   */
  icons?: boolean;
  /** 生成的 mixer snippet 文件名；默认 "vite-mixer.liquid" */
  mixerSnippet?: string;
  /** dev 下允许的主题仓库分支前缀列表（任一命中即通过）；默认 ["dev"]，传 false 关闭 */
  branchPrefix?: string[] | false;
  /**
   * dev 下被 git 跟踪的 mixer snippet 的 index 管理：
   * "verify"（默认）要求 index 中为当前生产形态，并打上 skip-worktree；
   * "track" 只打 skip-worktree，不检查 index 形态；
   * false 不做任何 git 操作
   */
  gitMixer?: "verify" | "track" | false;
  /**
   * 额外整页 reload 的目录（相对 root）；传 false 整体关闭 :reload 的整页刷新
   *（如想交给 `shopify theme dev` 自带的 live reload——两套机制同开会双重刷新）
   */
  fullReload?: string[] | false;
  /** dev snippet 使用的 Vite origin；默认 local，network 用于局域网，完整 URL 用于代理或 tunnel */
  devOrigin?: "local" | "network" | (string & {});
  /**
   * dev 启动前清点本机已经存在的 `shopify theme dev` / `shopify app dev`，
   * 超过此数即告警并列出。默认 0；传 false 关闭检查。
   * 多个 dev 进程共享同一账号的 API 配额，会拖慢预览甚至触发 429/502。
   */
  parallelWarn?: number | false;
  /**
   * dev 下拦截 Shopify 隐私横幅的同源请求，避免开着店面密码的店铺预览中途整站跳到 /password；
   * 默认 true。开启时横幅在 dev 预览里不显示；店铺没有密码且需要在 dev 里查看横幅时传 false。
   */
  consentGuard?: boolean;
  /**
   * 店铺当前上线版本对应的 Git ref（如 GitHub 集成连接 main 时的 "origin/main"）。
   * 设置后，发布门禁要求上下文 JSON 引用的 section / block 已在该版本的 parent 中——
   * Shopify GitHub 同步先于 parent 校验上下文 JSON。默认不设置，只校验本地一致性。
   */
  liveRef?: string;
  /** 开启 debug 日志；默认 false（经参数传入，不读 process.env） */
  debug?: boolean;
}

// 工厂合并 DEFAULTS 后的选项：被默认值覆盖的字段转为必有，统一封装进 Theme Runtime。
export type ResolvedOptions = ShopifyThemeOptions &
  Required<
    Pick<
      ShopifyThemeOptions,
      | "mixerSnippet"
      | "branchPrefix"
      | "gitMixer"
      | "fullReload"
      | "devOrigin"
      | "parallelWarn"
      | "consentGuard"
      | "debug"
    >
  >;
