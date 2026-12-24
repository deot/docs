# @deot/docs-markdown

`@deot/docs-markdown` 提供 Vue 3 Markdown 渲染组件，内置文档指示器、标题锚点、链接识别、tip/warning 容器、tabs 分栏、代码高亮预览和按需加载的 Playground 容器。

## 安装

```bash
pnpm add @deot/docs-markdown @deot/docs-locale @deot/vc vue
```

## 快速开始

```vue
<template>
	<Markdown :value="source" :locale="zhCN" />
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { Markdown } from '@deot/docs-markdown';
import { zhCN } from '@deot/docs-locale';
import '@deot/docs-markdown/dist/index.style.css';

const source = ref('# Hello @deot/docs');
</script>
```

组件接受 `modelValue` 或 `value` 字符串。当前组件负责渲染，不会修改传入的 Markdown 内容。
`locale` 可显式传入 `Language`；未传入时优先使用上层 `provideLocale()`，否则回退到 `en-US`。
`theme` 控制排版皮肤（`'default' | 'traditional'`），与站点 light/dark 正交。
`playground` 可传入站点级 Playground 默认 props；`:::playground` 块内 JSON5 配置会浅合并覆盖这些默认值。Playground 默认在当前文档直接渲染（`local: true`）；需要 iframe 时写 `local: false`。

## 文档指示器

指示器默认开启。它是贴在正文一侧的**小地图**（空间 scrubber），不是第二份目录：刻度与文档壳大纲使用同一份标题（有章节标题时不含页面 h1），按标题在正文中的纵向比例铺在固定高度条上，并用可视窗口标出当前主滚动范围。支持悬停预览、点击定位和拖动浏览，**只滚动、不改 hash**。章节名称导航仍由文档壳右侧大纲负责。

定位与文档壳大纲一致：`sticky` 贴顶，高度按正文与主滚动可视区域封顶，轨道上下 padding 为 `40px / 96px`。

```vue
<Markdown
	:value="source"
	:indicator="{
		position: 'left',
		preview: true,
		draggable: true,
		top: 0,
		height: 480
	}"
/>
```

传入 `:indicator="false"` 可以完全关闭；传入 `true` 或省略该属性时使用默认配置。对象支持以下参数：

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `preview` | `boolean` | `true` | 是否展示悬停摘要。 |
| `draggable` | `boolean` | `true` | 是否允许拖动快速浏览。关闭后仍可点击轨道定位。 |
| `position` | `'left' \| 'right'` | `'left'` | 指示器所在侧。文档壳中有斜纹轨时靠近 `rail--start` 右侧或 `rail--end` 左侧，并留 8px 间距。 |
| `top` | `number \| string` | `0` | sticky 贴顶偏移，数字按 px 处理。 |
| `height` | `number \| string` | 按正文/视口封顶 | 小地图总高度（含上下 padding）。数字会与封顶值取较小值；未配置时使用封顶后的 px。 |

## Markdown 扩展

### 提示容器

````markdown
:::tip
这是一段提示。
:::

:::warning
这是一段警告。
:::
````

### Tabs 分栏

每一栏用 **4 个反引号** 的 fence（info 为 `markdown <标题>`），这样栏内还能写普通 ` ``` ` 代码块。切换时写入 `?tab=<id>`（标题小写、空白变 `-`；非 ASCII 与标题锚点一致做 `encodeURIComponent`）。

`````markdown
:::tabs
````markdown Linux
Linux 安装步骤，可含普通代码块：

```ts
const value = 1;
```
````
````markdown Android
Android 安装步骤。
````
:::
`````

栏内若再嵌套 `:::tip` / `:::playground` / `:::warning`，外层必须加长冒号（`::::tabs` … `::::`）。`markdown-it-container` 会按「足够长的纯 `:::` 行」闭合外层，内层结束标记会提前关掉 `:::tabs`。

``````markdown
::::tabs
````markdown Demo
:::tip
嵌套提示。
:::
````
::::
``````

### 单文件 Playground

````markdown
:::playground
```vue
<template>
	<strong>Hello Playground</strong>
</template>
```
:::
````

### 多文件 Playground

多文件模式要求每个 fence 声明唯一文件名。可以在 HTML 注释中的 JSON5 配置里指定入口、视图和视口：

````markdown
:::playground
<!--
<config lang="json5">
{
	entry: 'main.js',
	title: '多文件示例',
	views: ['runtime', 'files'],
	viewport: 375,
	viewportOptions: ['auto', 375, [375, 667]]
}
</config>
-->
```js main.js
import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
```
```vue App.vue
<template>
	<h1>Hello</h1>
</template>
```
:::
````

支持的 `views` 值为 `runtime` 和 `files`。`viewport` 可为 `auto`、正数宽度或 `[width, height]`。
`title` 为可选字符串，显示在运行时顶栏左侧；空串或不传不渲染。有标题时会生成锚点 id（可用 `#...` 跳转），规则与 markdown heading 一致；也可用 `id` 显式覆盖。
`expandable` 为可选：`true` 展开到剩余视口，正数为展开目标高度（px）；未配置时不显示展开控件。
`previewScroller` 为可选布尔值：开启后在 iframe 内用 `@deot/vc` Scroller 替换原生滚动条；会动态探测 `Scroller`，不存在则回退。

### 按端过滤

同一篇文档里既有桌面示例又有移动端示例（`mobile`）时，可以只显示一端：

```vue
<Markdown :value="source" platform="mobile" @platforms="value => available = value" />
```

`platform` 可为 `all`（默认，不过滤）、`desktop`、`mobile`。`platforms` 事件在每次渲染后给出正文中存在的端。切换只改变显隐，不重新渲染，已经运行的示例保留状态。归类规则：

- 开启 `mobile` 的示例属于移动端，其余属于桌面端；一节（含子节）内的示例全部属于另一端时，整节连同标题和说明一起隐藏。
- 一节内两端都有时，标题和说明保留，只隐藏另一端的示例，子节分别判断。
- 没有示例的小节始终保留；正文第一个标题视为页面标题，不会整节隐藏。
- 全文只有一端示例时不过滤。

用 `mobile` 示例讲两端共用的内容时，在块配置里写 `platform: 'all'`，两端都会显示；也可以写 `'desktop'` / `'mobile'` 直接指定。该字段只用于过滤，不传给 Playground，也不能写在站点默认值里。

配置取值非法时整块替换为 `PLAYGROUND: …` 错误，只报第一条。未知键（附最接近的键名）、`mobile` 下不生效的键（`views`、`expandable`、`previewScroller: false`、`viewport` / `viewportOptions` 中的 `'auto'`）以及不合法的 JSON5 只产生警告，不阻止渲染：警告写在挂载点的 `data-warnings` 上，挂载时输出到 `console.warn`；`<Markdown show-playground-warnings>` 时同时显示在示例上方（`.docs-playground-warning`）。挂载点和错误节点都带 `data-source-line`（源文件中 `:::playground` 的行号，tabs 内同样按源文件计算）。

Playground 会在浏览器里编译 Vue SFC 的 `<style lang="scss">` 以及独立 `.scss` / `.sass` 文件。下划线 partial（如 `_variables.scss`）只作为 `@use` 依赖，不会单独注入预览。

Playground 只在页面出现 fence 或 `:::playground` 时动态加载。使用 Playground 容器时，还需要加载 `@deot/docs-playground/dist/index.style.css` 和宿主应用使用的 `@deot/vc-components` 样式。

## 公共 API

| 导出 | 说明 |
| --- | --- |
| `Markdown` | Vue Markdown 渲染组件。 |
| `parseMarkdownSearchSections(content)` | 使用渲染器相同的标题锚点规则提取文档标题、正文和小节，供搜索索引使用。 |
| `toMarkdownTabId(title)` | 将 Tab 标题转为 `?tab=` id。 |
| `markdownTabQueryKey` / `createHistoryTabQueryAdapter` | 文档壳可 `provide` Router 版适配器；独立预览回退 history。 |

类型：`MarkdownSearchDocument`、`MarkdownSearchSection`、`MarkdownIndicatorConfig`、`MarkdownIndicatorOptions`、`MarkdownPlaygroundConfig`、`MarkdownPlaygroundMountProps`、`MarkdownPlaygroundPlatform`、`MarkdownPlatform`、`MarkdownTabQueryAdapter`。

`Markdown` 提供 `rendered(source, sourceLines)` 事件；`sourceLines` 与预览内容的顶层元素一一对应，记录从 1 开始的原文行号，供编辑器同步滚动。
`rendered` 在本次 Markdown、Tabs、CodePreview 和 Playground 容器挂载并完成 Vue 更新后发出，
不表示 Playground iframe 的编译、网络资源或动态运行内容已经就绪。旧渲染和卸载后的任务不会发出事件。

底层 markdown-it 实例和内部指令不是包入口的公共导出。搜索解析结果不会包含代码围栏和 HTML 内容。

## 仓库内 examples

在 monorepo 根目录执行 `npm run dev` 可预览 [`packages/markdown/examples`](examples/) 下的 Markdown 与 Playground 容器示例。

## 仓库内验证

在仓库根目录执行：

```bash
npm run test -- --package-name markdown
npm run build -- --package-name markdown
```

## 许可证

MIT
