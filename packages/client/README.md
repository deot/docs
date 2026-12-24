# @deot/docs-client

`@deot/docs-client` 是浏览器端文档应用壳，提供多语言路由、五个布局插槽、Markdown、远程 SFC 与模块化页面渲染，以及带 IndexedDB 缓存和更新订阅的 `ResourceGateway`。

## 安装

```bash
pnpm add @deot/docs-client
```

## 快速开始

页面需要先声明 `#app` 和 `window.$docs`，再加载样式与 ES module：

```html
<div id="app"></div>

<script>
	window.$docs = {
		namespace: 'my-docs',
		layout: {
			header: {
				brand: {
					logo: './logo.svg',
					label: { 'zh-CN': '组件文档', 'en-US': 'Component Docs' },
					value: '/guide'
				},
				nav: {
					'zh-CN': [
						{ label: '指南', value: '/guide' },
						{
							label: '生态',
							children: [
								{ label: 'GitHub', value: 'https://github.com/deot/docs' }
							]
						}
					],
					'en-US': [
						{ label: 'Guide', value: '/guide' }
					]
				}
			}
		},
		locales: {
			'zh-CN': {
				label: '简体中文',
				client: {
					search: { placeholder: '搜索文档' }
				}
			},
			'en-US': { label: 'English' }
		},
		routes: {
			'/components/:name': {
				content: 'default',
				sidebar: './sidebar.json',
				header: 'default',
				footer: 'default',
				extra: null
			},
			'*': '/components/installation'
		},
		resolve: {
			markdown: ({ value }) => `./${value}.md`
		},
		modules: {},
		styles: {}
	};
</script>

<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@deot/docs-client/dist/bundle/index.style.css">
<script type="module" src="https://cdn.jsdelivr.net/npm/@deot/docs-client/dist/bundle/index.js"></script>
```

普通 ES 位于 `dist/index.js`，供项目打包器使用；浏览器直接加载使用 `--bundle-package client` 生成的 `dist/bundle/index.js`。Client 显式引入 Renderer、Markdown、Playground 的公开 CSS，`dist/bundle/index.style.css` 提供完整主应用样式。各子包保留独立 CSS 出口，Playground iframe 的样式由预览配置单独处理。

入口模块检测到页面存在 `#app` 时会自动调用 `bootstrap()`。也可以在不触发自动启动的环境中导入并手动调用：

```ts
import { bootstrap } from '@deot/docs-client';

const { app, router, disconnect } = await bootstrap(window.$docs);
```

`disconnect()` 用于关闭当前实例创建的 SSE、空闲预加载和联网恢复监听。

## Redirect 约定

`sessionStorage['@deot/docs:redirect']` 是文档站点的深链约定：把待还原的**同站绝对路径**交给 Client，启动后再导航到部署目录内的对应路由。

HTML5 路由模式下，静态托管通常只会把未知路径交给入口 HTML 或自定义 404 页，不会像 `doc dev` / `doc preview` 那样做 history fallback。任意入口（常见是与 `index.html` 配套的 `404.html`）写入该键后跳转到**站点入口**（部署目录，例如 `'/'` 或 `'/docs/'`）：

```html
<script>
	sessionStorage['@deot/docs:redirect'] = location.pathname + location.search + location.hash;
</script>
<meta http-equiv="refresh" content="0;URL='/'" />
```

`bootstrap()` 在路由就绪后读取并清除该键。路径必须以 `/` 开头且不能是 `//`，且必须落在当前部署目录内；随后 `router.push` 去掉部署前缀后的路由。非法或越界值会被丢弃，但键仍会清除，避免下次启动误跳。仓库根目录 [`404.html`](../../404.html) 是一份可直接部署的实现，其中刷新地址是本仓库的 `/docs/`；其他站点应改成自己的入口。

## `$docs` 配置

| 字段 | 说明 |
| --- | --- |
| `locales` | 语言代码到 `{ label, client?, markdown?, playground?, renderer? }` 的映射；第一项是默认文档语言。 |
| `routes` | 去掉语言前缀后的路由配置。字符串和函数表示重定向。 |
| `history` | 可选的 `'hash'` / `'html5'`，显式配置优先。省略时，当前地址协议为 HTTP/HTTPS 使用 HTML5，其他协议（如 `file:`）使用 Hash。Hash 模式保留入口文件及查询参数，路由写在 `#/…` 中；资源基准 URL 仍使用实际部署目录或 `base`。 |
| `base` | production 资源的基准 URL。可省略；未配置时由客户端在路由启动前根据当前地址推导。 |
| `favicon` | 页面已有 favicon 链接时保留原配置，不修改或额外注入。否则使用此站点图标 URL；未配置时使用 `layout.header.brand.logo`，按当前语言选择并回退到站点默认语言。Client 自动设置 `link rel="icon"`，从 Data URL 的 MIME 或文件扩展名识别 `type`（SVG、ICO、PNG、JPEG、GIF、WebP、AVIF、BMP）；无法识别时省略 `type`，由浏览器判断。 |
| `namespace` | IndexedDB 缓存隔离标识；未设置时使用规范化后的 `base`。 |
| `repository` | 当前文档项目的远程仓库页面。Header 在语言与工具之间展示入口，并在新窗口打开；GitHub 地址还会用于生成默认 Footer 的 Issues、需求与 Releases 链接。 |
| `modules` | 站点级裸模块名到 URL 的映射，对所有 Playground（含 Markdown）生效；各预览可通过实例 `options.builtinImportMap.imports` 覆盖，优先级高于站点配置和管理页覆盖；远程 SFC 也可通过实例 `builtinImportMap` 覆盖。`doc dev` 会把工作区源码编到 `/__docs/module/<包名>`；development 下可以把同名 key 指到该地址，直接打开 HTML 时不要使用它。 |
| `styles` | 站点级预览 CSS 默认地址；同名 key 覆盖内置样式表，也可追加。`local: true` 加载到宿主页面，`local: false` 加载到 iframe。管理页 `/:lang/__docs/playground-resource` 与 `modules` 同一张表管理，管理页覆盖优先。 |
| `prefetch` | 空闲预加载开关或 `{ batchSize, idleTimeout }` 配置，默认开启。 |
| `theme` | 主题开关或 `{ default: 'system' \| 'light' \| 'dark', colors?: { ... } }`，默认跟随系统。`colors` 配置 Docs 语义色，支持分别设置亮暗值。 |
| `layout.header` | 内置 Header 配置；`brand.logo`、`brand.label` 和 `brand.value` 均支持固定值或按语言配置。文案未配置时回退到 `namespace` 和内置翻译，链接未配置时指向当前语言首页。站内链接自动补语言前缀，外链在新窗口打开。`nav` 是搜索后的横向导航，未配置时不渲染；条目复用 Sidebar 的 `{ label, value?, children? }` 结构，支持固定数组或按语言配置，有 `children` 的项以下拉展示。 |
| `layout.footer` | Footer 内容；未配置或 `default` 使用内置分组，`false` 全局隐藏，也可配置 `{ nav, poweredBy }`。两项均支持按语言代码配置，`nav` 复用 Sidebar 的 `{ label, value?, children? }` 结构，按四等分列渲染。底部左侧复用 Header 品牌，右侧为 `poweredBy`；主题切换仍在 Header。 Markdown content 页眉右侧可切换常规（1020px）/ 超宽（1200px）/ 全宽，默认超宽，站点 Footer 内栏同步该宽度；选择按站点 namespace 写入 `deot-docs-settings` IndexedDB。正文同时有桌面与移动端示例时，宽度切换左侧显示「全部 / 桌面 / 移动」，只展示所选端的示例小节，默认全部，选择同样按 namespace 保存；锚点指向被隐藏的小节时临时显示全部，换页后恢复。有标题时在正文右侧显示「大纲 / On this page」。文档指示器是贴轨小地图（密度 + 可视窗口），不占宽度，只滚动不改 hash。 |
| `renderers` | 业务自定义 Renderer 模块注册项；type 必须使用非 `docs:` 的命名空间。 |
| `resolve.markdown` | 根据 `lang`、`value` 和当前路由生成 Markdown 逻辑地址。 |
| `resolve.resource` | 将任意逻辑资源转换为最终 URL。 |
| `runtime.cdn` | HTML 启动入口选定的 npm CDN 前缀；launch 缺省使用 jsDelivr。 |
| `resolve.cdn` | 同步处理内置 CDN 转换后的 `{ url }`，空结果保留转换后的地址。 |
| `resolve.link` | 将 Markdown 原始链接同步转换为外链或包含语言的站内 Router 地址。 |

`modules` 为 Playground 的实际导入提供地址映射，`local: true` 与 `local: false` 都按「内置默认 → `$docs.modules` → 管理页覆盖 → 实例 `options.builtinImportMap.imports`」合并。远程 SFC 的实例配置使用 `builtinImportMap`。未显式配置的模块先使用内置映射；其余 npm 包名按默认 CDN 的 ESM 规则补齐地址，无须逐个登记。local 模式默认复用宿主的 Vue 和 vue-router，显式覆盖时才加载对应地址。

`doc dev` 提供的 `/__docs/module/<包名>` 仅用于开发，要求工作区中存在可编译的对应源码包；preview 和 build 不提供该地址。例如，在本仓库开发时使用本地 `@deot/docs-locale`：

```js
if (window.__DOCS_RUNTIME__?.mode === 'development') {
	window.$docs.modules = {
		'@deot/docs-locale': '/__docs/module/@deot/docs-locale'
	};
}
```

| 配置方式 | 开发环境 | 生产环境 |
| --- | --- | --- |
| 在 development 条件内把真实 npm 包名映射到本地源码 | 使用配置的本地模块。 | 该分支不执行，使用内置映射或按包名补齐 CDN ESM 地址；公共 CDN 能提供该模块时，无须另配。 |
| 在 development 条件内映射自定义别名、私有模块等 | 使用配置的本地模块。 | 需要显式声明生产可访问的 ESM 地址；不会根据开发地址推导线上地址或真实包名。 |
| 不加 development 判断，直接配置本地路径 | 使用配置的路径。 | 仍使用同一路径，不会自动转换成 CDN 地址；需要按环境配置，或保证生产也能访问该路径。 |

显式模块地址加载失败会报错，不会自动退回 CDN。`modules` 的自动补齐仅解决 JS 模块地址，不会推断其依赖的自定义 CSS；样式仍按下述 `styles` 规则配置。

`styles` 内置 `@deot/style/dist/index.normalize-only.css`、`@deot/vc-components/dist/index.style.css` 和 `@deot/style/dist/index.css`，未覆盖时使用 CDN。开发时可仅覆盖本地地址：

```js
if (window.__DOCS_RUNTIME__?.mode === 'development') {
	window.$docs.styles = {
		'@deot/style/dist/index.normalize-only.css': '/packages/index/dist/index.normalize-only.css',
		'@deot/style/dist/index.css': '/packages/index/dist/index.css'
	};
}
```

上述配置只在 development 执行，生产环境无须再声明这两张内置 CSS。不同写法的行为如下：

| 配置方式 | 开发环境 | 生产环境 |
| --- | --- | --- |
| 在 development 条件内覆盖内置 CSS 的同名 key | 使用配置的本地 CSS。 | 该分支不执行，自动使用内置 CDN，无须另配。 |
| 在 development 条件内添加非内置的自定义 CSS | 使用配置的本地 CSS。 | 不会自动加载；需要在生产配置中显式声明可访问的地址。 |
| 不加 development 判断，直接配置本地路径 | 使用配置的路径。 | 仍使用同一路径，不会自动转换成线上地址；应按环境配置地址，或保证生产也能访问该路径。 |

`styles` 只自动补齐内置样式表，不会根据模块导入推断自定义 CSS。管理页已保存的 CSS 覆盖优先于上述默认配置。

`local: true` 的 CSS 作用于整个宿主页面，也可能影响其他示例；相同 URL 的链接在多个实例之间共享，卸载时只清理已无引用且由 Playground 创建的链接。`local: false` 的 CSS 只加载到对应 iframe。

每个对象路由支持 `header`、`sidebar`、`content`、`footer` 和 `extra` 五个插槽：

- `null`：不渲染；
- `default`：content 使用 Markdown resolver，sidebar 加载 `./sidebar.json`，header/footer 使用内置组件；
- `.md`：渲染 Markdown；
- `.json`：解析为数据，当前主要用于递归 sidebar；
- `.vue`：通过独立 Playground iframe 渲染远程 SFC。
- `.page.json`：使用 `@deot/docs-renderer` 渲染模块化页面，并订阅 Gateway 内容更新。

Sidebar 使用递归的 `{ label, value?, children?, icon?, tag? }` 结构。原有 JSON/Gateway
加载方式保持不变，也可以直接传入 JavaScript 数组：

- `icon`：字符串可为图片 url、base64，或 `@deot/vc` Icon 的 `type`；也可传 `[normal, selected]`，路由激活时用第二项。
- `tag`：行尾小标签文案，如 `NEW`（仅侧栏渲染；Header / Footer 的 `nav` 忽略）。

```js
const routes = {
	'/components/:name': {
		sidebar: [
			{
				label: '开始使用',
				value: '/components/installation',
				icon: 'home',
				tag: 'NEW'
			},
			{
				label: '组件',
				children: [
					{
						label: 'Button',
						value: '/components/button',
						icon: ['circle', 'circle-fill']
					}
				]
			}
		]
	}
};
```

多语言站点可以传入以 lang 为键的数据映射；当前语言缺失时回退到站点默认语言：

```js
const sidebar = {
	'zh-CN': [{ label: '简介', value: '/guide' }],
	'en-US': [{ label: 'Introduction', value: '/guide' }]
};
```

### 页面布局

路由对象的 `layout` 缺省为 `'default'`。设为 `'none'` 时只渲染 `content`，跳过文档布局、Header、Sidebar、Footer、extra、边缘装饰和正文留白：

```js
const routes = {
	'/remote-sfc-example': {
		layout: 'none',
		content: 'https://example.com/theme-audit.vue'
	}
};
```

### 直接渲染资源

内置 `/__docs/preview?url=...` 无需配置业务路由，默认使用 `layout: 'none'`。
按资源 URL 的 pathname 区分：`.vue` 使用无外框 Playground；`page.json` 和
`*.page.json` 使用只读 Renderer，并校验现有 RendererDocument 协议。
普通配置路由对 `.json` 的分类保持不变。

```js
const query = new URLSearchParams({
	url: 'https://raw.githubusercontent.com/deot/vc/refs/heads/main/packages/components/theme/examples/theme-audit.vue'
});
const href = `/__docs/preview?${query}`;
```

`url` 必填且只能指定一个资源；源地址的 query 和 hash 会保留。
可选 `lang` 使用已配置的语言，省略或无效时回退站点默认语言。
可选 `styles` 为追加的 CSS URL 列表，支持 HTTP(S) URL 与站点根路径：

```js
const query = new URLSearchParams({ url: sourceUrl, styles: '/theme.css,/custom.css' });
// URL 自身包含逗号时，使用重复参数，每个参数是一条完整 URL。
query.delete('styles');
query.append('styles', 'https://example.com/theme.css?fonts=a,b');
query.append('styles', '/custom.css');
```

样式按声明顺序追加；同一 URL 去重并复用已加载的宿主 `<link>`。
仅修改 `styles` 不重新加载 `.vue` 或 `.page.json`；切换资源、移除参数或离开预览时
释放样式引用，只删除预览创建且已无引用的节点。加载失败会显示 CSS 错误，保留预览内容。

复杂配置可使用 `raw`，通过 `@deot/helper-unicode` 的 `encode(JSON.stringify(config))`
生成，预览入口使用 `decode` 还原。`raw` 存在时以它为完整配置，不与明文参数混合：

```js
import { encode } from '@deot/helper-unicode';

const config = {
	url: sourceUrl,
	styles: ['https://cdn.jsdelivr.net/npm/@deot/vc-components@1.2.7/dist/index.style.css'],
	modules: { lodash: 'https://esm.sh/lodash-es' },
	playground: {
		local: true,
		styleless: false,
		views: ['runtime', 'files'],
		viewport: [375, 640],
		previewInset: [8, 16],
		expandable: true,
		title: 'Component preview'
	},
	lang: 'zh-CN'
};
const query = new URLSearchParams({ raw: encode(JSON.stringify(config)) });
const href = `/__docs/preview?${query}`;
```

`modules` 是模块说明符到 ESM URL 的映射，仅覆盖当前远程 SFC 的导入表。
`local: true` 与 `local: false` 均按「实例配置 > 管理页覆盖 > `$docs.modules` > 内置默认」合并，不修改全站配置。
`playground` 复用现有组件参数，作用于 `.vue` 和 page.json 内的
`docs:sfc` 块；省略时沿用站点默认，`styleless` 默认 `true`。
支持 `local`、`styleless`、`previewScroller`（布尔值）、`views`（`runtime` / `files` 数组）、
`viewport`（`auto`、宽度或宽高数组）、`previewInset`（数值或垂直/水平数组）、
`expandable`（`true` 或目标高度）和 `title`（字符串）。iframe 模式也接收配置中的 CSS。
这里只检查 `playground` 是对象，并提取上述展示参数；具体参数由 Playground 自身处理，
`files`、`entry` 等源码数据不接受链接覆盖。

`/__docs/raw-editor` 提供通用 JSON 编辑器和目标地址，实时生成带 `raw` 的链接，支持复制和打开。
JSON 可以是对象、数组或其他 JSON 值；目标页面负责验证自己的配置。默认目标为 preview，
也可选择 markdown-editor 或输入 HTTP(S) / 相对地址，原有查询参数和 hash 会保留。
访问 `?raw=...&target=...` 自动解码回填；粘贴已有 `?raw=...` 或 `?url=...&styles=...`
链接也能导入。JSON 或目标地址无效时保留输入并停用链接操作。

`/__docs/markdown-editor` 使用本仓库的 `Markdown` 组件实时预览，支持 `?url=...` 和相同的
`?raw=...` 配置协议。`styles` 加载预览 CSS，`modules` 覆盖当前 Markdown Playground 的模块映射，
`playground` 提供块级配置可覆盖的默认展示参数。相对图片和链接以实际加载的 Markdown 地址为基准。
编辑区保留行号与撤销，编辑和预览都使用 `Scroller`；支持打开本地 Markdown、复制原文、
重置初始内容、按 Markdown 块双向同步滚动及主题切换。同步默认关闭并保存设置。
两栏之间的分隔线可拖动调整宽度，也可聚焦后使用左右方向键；窄屏继续上下排列。
显式链接优先于草稿；裸路由恢复最近草稿，否则使用示例。重置远程/本地文件时恢复其初始内容，
裸路由恢复示例；只有编辑、打开本地文件及重置会写入草稿。

PDF 使用浏览器打印对话框，可另存为 PDF；正文、代码和表格保留文字，原始图片/SVG 保留其内容。
最新 Markdown 和代码块挂载完成后可以导出，默认 A4 纵向、10mm 页边距及浅色打印排版。
Playground iframe 的运行态与正文挂载完成不同，具体动态内容输出受浏览器打印能力影响。

相对资源地址沿用现有 Resolver；源码依赖相对于源文件解析。
缺失参数、不支持的资源以及加载或解析失败会显示页面错误。
开发和生产预览服务均支持直接访问及刷新此入口；静态部署仍需 HTML history fallback。

### 首页

未配置 `routes['/']` 时，Client 渲染空画布首页（默认 Header/Footer、无 Sidebar）。把首页文档写在 `routes['/'].content`：可以是 Renderer 文档、`.page.json` 地址，或按语言的映射（缺语言回退 `en-US`）。Client 不内置示例页：

```js
window.$docs = {
	routes: {
		'/': {
			content: {
				'zh-CN': './pages/home.page.json',
				'en-US': {
					schemaVersion: 2,
					meta: { id: 'home-en', title: 'Home' },
					layout: {
						mode: 'sortable',
						maxWidth: 1920,
						minHeight: 600,
						background: '#fff'
					},
					blocks: []
				}
			}
		}
	}
};
```

`content` 为 `'default'` / Markdown / SFC / `null` 时仍覆盖内置首页，走普通 ResourceSlot。其它路由上的 `content` 也可以写成语言映射，缺语言回退站点默认语言。

首页入口链接由站点文档自己声明。业务 routes 和 Sidebar 只决定内容页怎么走：

1. 按 routes 的声明顺序选择路由模式；
2. 静态内容路由可以直接作为入口；
3. 动态路由按 Sidebar 深度优先顺序寻找第一个完整匹配的 value；
4. 当前模式无法实例化时继续下一模式。

`/packages/:name`、`/components/:name`、`/api/:version/:name` 等只是业务配置，Client 不固定前缀、参数名或参数数量。

路由的 `content` 也可直接传入 Renderer 文档。`/:lang/__docs/renderer-editor` 在所有运行模式下都会注册；可从 Header 进入，编辑 Markdown、远程 SFC、内置模块和业务通过 `renderers` 声明的模块。development 下保存会 `PUT /__docs/page`，body 为 `{ lang, source, document }`，只写入工作区内带语言前缀的 `.page.json`；production 不开放该接口，仍可使用导入、导出和预览。Combo 草稿写入 IndexedDB 库 `deot-docs-renderer`，与 Gateway 的 `deot-docs` 分库。

对照组合与短路径 `/:lang/renderer-editor-demos` 仅在 development 注入；目录页列出全部演示，`?name=landing` 进入对应 Combo。若站点占用了 `/renderer-editor-demos`，改从 `/:lang/__docs/renderer-editor-demos` 访问。production 不注册这些演示路由。工厂函数也可直接赋给 `routes['/'].content` 或其它路由 `content`：

| 查询 | 内容 |
|---|---|
| （无 `name`） | 演示目录；第九格进入空白 `/renderer-editor` |
| `?name=sortable` | 空白流式画布 |
| `?name=landing` | Hero → Features → Steps → FAQ → CTA |
| `?name=shared` | Title / Text / List / Image / Actions / Space |
| `?name=promo` | 广告位四种样式（模块 type 仍是 `ads`） |
| `?name=docs` | `docs:markdown` + `docs:sfc` |
| `?name=combo` | 落地模块 + Markdown + 广告位 |
| `?name=draggable` | 自由画布 |
| `?name=selection` | 预置 selection 组合框 |

演示文档可由 `createRendererEditorDemoDocument(name, lang)` 生成（`@deot/docs-client` 导出），也可直接指向保存后的 `.page.json`：

```ts
window.$docs = {
	routes: {
		'/': {
			content: {
				'zh-CN': './home.page.json'
			}
		}
	}
};
```

### Locale 与 lang

`lang` 始终来自当前路由，用于文档资源寻址、搜索与缓存隔离；`locale` 只负责界面文案。Client 会在路由切换时同步 `<html lang>`。内置 `zh-CN` 和 `en-US`，自定义语言或缺少字段会逐字段回退到 `en-US`。翻译 key 必须属于 `client.*`、`markdown.*`、`playground.*` 或 `renderer.*`。

### Theme

内置 Header 在启用主题时展示切换入口。Client 同步维护 `<body data-doc-theme>` 与 `<body data-vc-theme>`，因此 Docs 和 `@deot/vc` 会使用同一套 Light/Dark 状态。用户选择按站点 namespace 保存到 IndexedDB；首次进入时依次使用已保存设置、HTML 预设、配置默认值和系统偏好。

公共主题类型、`--docs-*` 语义变量和 SCSS 工具由 `@deot/docs-theme` 提供；Client 仅负责运行时状态、持久化和切换动画。Markdown、Playground 和 Client 的构建都会内联同一份变量样式，不要求页面额外加载主题 CSS。

```js
window.$docs = {
	// 其他配置
	theme: {
		default: 'system',
		colors: {
			'color-primary': { light: '#15803d', dark: '#86efac' },
			'color-secondary': 'light-dark(#4338ca, #a5b4fc)',
			'background-color-primary-light': { light: '#f0fdf4', dark: '#143322' },
			'color-contrast-light': '#ffffff'
		}
	},
	// Markdown / Playground / Renderer 组件的站点默认 props（与 light/dark 正交）
	components: {
		markdown: { theme: 'default' },
		playground: { previewInset: 16 },
		renderer: { fit: 'width' }
	}
};
```

`components.markdown.theme` 为排版皮肤（`'default' | 'traditional'`）。`components.playground` 会作为 Markdown 内嵌 Playground 与远程 SFC 的默认 props；`:::playground` 块内 JSON5 配置会覆盖站点默认。`components.playground.mobileDefaults` 只在块开启 `mobile` 时合并（块配置优先，`previewVariables` 按 `name` 合并），适合放移动端专用的 `previewVariables`；远程 SFC 不使用它。`components.renderer.fit` 作用于发布页 Renderer（Combo 编辑器不读该配置）。

`theme.colors` 的键名与 `--docs-*` CSS 变量一致，省略前缀。值可以是亮暗共用的 CSS 字符串（包括 `light-dark(...)`），也可以是 `{ light, dark? }`；省略或留空的 `dark` 沿用 `light`。未配置项保留内置值，各项独立，不自动推导其他颜色。`background-color-primary-light` 是主色淡色背景，不是亮色模式主色。完整键表与旧变量迁移说明见 [Theme 文档](../theme/README.md)。

`background-color` 控制页面底色，`background-color-lightest` 控制 Header、侧栏、表格、分页、弹层和编辑器等模块的背景。两者默认均为亮色 `#fff`、暗色 `#171b24`，可分别配置。正文滚动容器和筛选栏保留透明背景，透出各自外层的页面底色。主题命名与分层参考 `@deot/vc`，默认配色及文字层级保持 Docs 原有视觉。

配色本身不持久化；停止或重新启动 Client 时恢复宿主变量。Renderer 的条目/按钮、block 显式配色优先于站点默认；VC 配色与 Playground iframe 配色保持独立，iframe 仅同步亮暗状态。

设置 `theme: false` 可关闭内置主题控制，也不应用站点配色。自定义 Header 可以从 `@deot/docs-client` 导入共享的 `Theme`，读取 `current/enabled/ready`，或调用 `Theme.set()`、`Theme.toggle()`；传入触发元素时，支持 View Transition 的浏览器会以该元素为圆心切换。

### 空闲预加载

首屏路由就绪后，Client 默认在浏览器空闲阶段预加载已配置资源。它会先准备 sidebar、SFC 及递归依赖，再按 sidebar 的深度优先顺序加载 Markdown 与页面文档；页面文档还会带上其引用的 Markdown / SFC。当前路由请求始终使用更高优先级。每批默认提交 2 个资源，单次等待空闲最长 1500ms：

```js
window.$docs = {
	// 其他配置
	prefetch: {
		batchSize: 2,
		idleTimeout: 1500
	}
};
```

设置 `prefetch: false` 可关闭自动预加载，不影响诊断页的手动 Prefetch。诊断页位于 `/:lang/__docs/database`。Playground 资源管理页位于 `/:lang/__docs/playground-resource`，可覆盖模块 import 与预览 CSS，并对当前地址做探测（阶段状态 waiting/pending/success/error）；`$docs.modules` 与 `$docs.styles` 作为站点默认对所有 Playground 生效，并出现在同一张管理表中。默认地址、探测结果与覆盖都保存在独立的 `deot-docs-playground-resource` IndexedDB 中；当前地址与默认不同才算覆盖，启动时只有覆盖会灌进内存。保存后对新打开的 Playground 生效；已挂载的 Playground 不会热更新 import map。回滚覆盖后回退默认地址。离线失败会保留历史内容和 error 状态；浏览器恢复联网后，只补充本会话失败、未完成和新发现的资源。

## Runtime 与资源寻址

production 页面不需要声明 runtime。`doc dev` 会在其他页面脚本前注入：

```js
window.__DOCS_RUNTIME__ = Object.freeze({
	mode: 'development',
	workspace: '/site/',
	events: '/__docs/events'
});
```

客户端会将它归一化到 `window.$docs.runtime`。默认寻址规则：

- development：`./guide.md` 解析为 `/site/{lang}/guide.md`；
- production：相对于 `$docs.base` 生成绝对 URL；未配置时，客户端会在路由启动前推导并固定部署目录；
- 相对依赖：相对于 `importer` URL 解析。普通 HTTP 源码从入口逐层追踪引用，补全扩展名、目录入口及 Sass partial，并复用成功解析的路径；GitHub Raw 优先使用仓库文件清单，API 限流、网络失败或清单不完整时回退到路径探测；glob 展开使用 jsDelivr 的备用文件清单。普通 HTTP 地址无法枚举目录，`import.meta.glob` 需预先展开为显式模块引用。

组件不应自行拼接资源 URL；应使用 `resolveResource()` 和 `createResourceIdentity()`。

同一份配置也可以按 runtime 切换数据源。例如源码仓库的 development 可返回本地子包 README，preview 和直接部署则返回仓库 Raw URL：

```js
const resolve = {
	markdown: ({ value }) => `packages/${value}/README.md`,
	resource: ({ source, runtime }) => runtime.mode === 'development'
		? `/${source}`
		: new URL(source, 'https://raw.githubusercontent.com/example/docs/refs/heads/main/').href,
	link: ({ href, lang, source }) => {
		const target = new URL(href, new URL(source, 'https://docs.local/'));
		if (target.pathname === '/packages/cli/README.md') return `/${lang}/cli`;
	}
};
```

`resolve.link` 为同步 Resolver。返回 `null`、`undefined` 或空字符串时保留原地址；返回绝对 URL 时保持浏览器外链行为；其他结果交给 Vue Router。Client 会把 Router 生成的真实 `href` 写回元素，因此复制链接、使用 deployment subpath 或在新标签打开时也能得到正确地址。锚点不会进入该 Resolver。

HTML 启动入口可在加载 [`@deot/docs-launch`](../launch/README.md) 前，将选定的 npm CDN 前缀写入 `$docs.runtime.cdn`；launch 缺省使用 jsDelivr，不执行探测或缓存选源结果。Client 与 Playground 在实际加载时，将 jsDelivr npm、旧 UNPKG 和 ESM UNPKG 地址转换到该节点，再调用 `resolve.cdn`；未知地址原样进入钩子。`modules` / `styles` 配置和缓存保留原始地址，换节点不会把默认记录变成用户覆盖。钩子不会被 launch 注册或覆盖。

## ResourceGateway

```ts
import {
	Gateway,
	createResourceIdentity
} from '@deot/docs-client';

const identity = createResourceIdentity(
	window.$docs,
	'zh-CN',
	'markdown',
	'./guide.md'
);
const page = createResourceIdentity(
	window.$docs,
	'zh-CN',
	'page',
	'./pages/home.page.json'
);

const record = await Gateway.load(identity);
const unsubscribe = Gateway.subscribe(identity, () => undefined);
```

`Gateway` 是共享的 `ResourceGateway` 实例；`Network` 是基于 `@deot/http` 的原始文本传输实例。资源 `type` 为 `markdown`、`sidebar`、`page`、`sfc`、`module` 或 `style`。

| Gateway 方法 | 说明 |
| --- | --- |
| `load(identity, options?)` | 优先返回可用缓存，并默认在后台重新校验。 |
| `revalidate(identity, options?)` | 等待一次网络校验完成。 |
| `prefetch(identities, options?)` | 将资源标记为预加载并批量加入调度队列；支持 priority 和 signal。 |
| `subscribe(identity, listener)` | 仅在成功内容 hash 变化时通知。 |
| `subscribeStatus(listener)` | 订阅 `waiting`、`pending`、`success`、`error` 请求状态。 |
| `poll(identityOrIdentities, options?)` | 显式开启单资源或批量轮询，并返回停止函数。 |
| `stopPolling(identity)` | 停止指定资源轮询。 |
| `list()` | 列出缓存记录。 |
| `invalidate(identity)` | 删除单个资源并取消对应请求。 |
| `clear()` | 清空全部资源并取消当前请求。 |
| `prune(namespace, retained)` | 删除指定 namespace 中不在保留集合内的资源。 |
| `setConcurrency(value)` | 调整全局请求并发数。 |

默认缓存数据库名为 `deot-docs`。有旧内容但最新请求失败时，内容状态仍为 `success`，请求状态为 `error`；内容订阅不会被纯请求状态变化触发。

## Header 搜索

内置 Header 会搜索当前 namespace、当前语言下已进入 Gateway 缓存的 Markdown 与页面文档。空查询展示最近访问结果；选择文档或小节后会记录历史，并支持收藏和删除。搜索不会主动请求资源，后台空闲预加载完成后会静默扩充结果。

搜索历史独立保存在 `deot-docs-search` 数据库中，最多保留 20 条，Gateway 的 Clear 和 Prune 不会删除这些导航历史。

## 其他公共导出

- Runtime：`initializeDocsRuntime`、`getDocsConfig`、`getDocsRuntime`。
- Resolver：`getDocsBase`、`getDocsDeploymentBase`、`getDefaultLanguage`、`getDocsNamespace`、`resolveResource`、`createResourceIdentity`、`resourceIdentityKey`。
- Playground 资源：`PlaygroundResource`、`PlaygroundResourceCache`。
- 演示文档：`createRendererEditorDemoDocument`、`RENDERER_EDITOR_DEMOS`、`listRendererEditorDemos`、`isRendererEditorDemo`、`rendererEditorDemoPath`。
- 类型：`DocsConfig`、`DocsComponentsOptions`、`DocsPrefetchOptions`、`DocsRoute`、`DocsRuntime`、`DocsLinkContext`、`DocsResourceType`、`ResourceIdentity`、`ResourceRecord`、`ResourceContentRecord`、`ResourceLoadOptions`、`ResourcePrefetchOptions`、`PlaygroundResourceRecord` 等。

## 仓库内验证

在仓库根目录执行：

```bash
npm run test -- --package-name client
npm run build -- --package-name client
```

## 许可证

MIT
