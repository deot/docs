# Markdown

这是 `@deot/docs-markdown` 在文档站点中的写法预览：标题、行内格式、容器块与 Playground 都会按站点主题渲染。页标题是文档里唯一的 H1。

## 概览

H2 默认作为章节标题。当 H2 后面紧跟 H3 时，H2 会变成眉题，紧跟的 H3 成为实际小节标题。

## Examples

### 基础示例

上面的 Examples 是眉题，这一节是 H3。

#### 四级标题与 `code`

标题内可以使用 `` `code` ``。

##### 五级标题

H5 适合更细的小节。

###### 六级标题

H6 是最深的标题层级。

### 连续小节

当前面不是 H2 时，H3 仍按普通小节标题排版。

## 段落与行内格式

这是一个普通段落。段落中可以包含 **粗体文本**、*斜体文本*、~~删除线文本~~、`行内代码`，以及[普通链接](https://example.com)。

需要在同一段中强制换行时，可以使用 HTML 的 `<br>`。<br>
这段文字会显示在上一行的下方。

Markdown 也会自动识别链接：https://example.com。

按 <kbd>⌘</kbd> + <kbd>K</kbd> 打开搜索。

## 引用

> 这是一段引用文本。
>
> 引用中可以包含 **强调内容**，也可以包含多段文字。
>
> > 这是嵌套引用。

## 列表

### 无序列表

- 第一项
- 第二项
  - 二级项目
  - 另一个二级项目
- 第三项

### 有序列表

1. 第一步
2. 第二步
   1. 子步骤一（嵌套仍显示为 `1.` / `2.`）
   2. 子步骤二
3. 第三步

### 包含段落的列表

- 列表项的第一段。

  列表项的第二段，用于展示多段内容。

- 包含 `行内代码` 和 **强调文字** 的列表项。

### 任务列表

与 GitHub 相同的 `- [ ]` / `- [x]` 写法，渲染为只读复选框：

- [x] 编写示例
- [ ] 补充测试
- [ ] 发布版本

## 表格

| 对齐方式 | 示例内容 | 说明 |
| :--- | :---: | ---: |
| 左对齐 | 居中 | 右对齐 |
| 文本 | `code` | 100 |
| **粗体** | [链接](https://example.com) | 200 |

表内也可以使用 `` `code` ``、粗体和链接。

## 图片

<figure>
<img src="https://dummyimage.com/672x378/d1d5dc/364153.png&text=Figure" alt="示例配图" />
<figcaption>示例图注：dummyimage.com 动态生成的配图</figcaption>
</figure>

独立 Markdown 图片（`![]()`）同样支持：

![Markdown 图片](https://dummyimage.com/480x270/d1d5dc/364153.png&text=Markdown)

## 分隔线

上方内容

---

## After the break

分隔线后面可以继续写新的章节。

## 代码

行内代码示例：`const message = 'Hello Markdown';`

```ts
interface User {
	name: string;
	age: number;
}

const user: User = {
	name: 'Deot',
	age: 18
};
```

```markdown
# Heading

Paragraph with **bold** and `inline code`.
```

### 代码块标题与行高亮

在语言后用 `[标题]` 显示文件名，用 `{行号}` 强调指定行，写法与 VitePress 一致：

````markdown
```ts [config.ts] {2,4-5}
export default {
	title: 'Docs',
	base: '/',
	lang: 'zh-CN',
	theme: 'light'
};
```
````

```ts [config.ts] {2,4-5}
export default {
	title: 'Docs',
	base: '/',
	lang: 'zh-CN',
	theme: 'light'
};
```

## HTML 内容

<details>
<summary>与传统 CSS 相比有什么不同？</summary>

传统写法里，同一个 class 会随状态做不同的事。展开后可以看到更多说明。

</details>

## Tip / Warning

空心描边（默认）：

:::tip
这是一条提示信息，适合补充说明或使用建议。

- 可嵌套列表与 `行内代码`
- 也可放 [普通链接](https://example.com)
:::

:::warning
这是一条警告信息，适合提醒风险或易错点。

1. 先核对配置里的 `token`
2. 再确认环境变量是否已注入
:::

品牌色块（`:::tip filled` / `:::warning filled`）：

:::tip filled
这是一条提示信息，适合补充说明或使用建议。

- 可嵌套列表与 `行内代码`
- 也可放 [普通链接](https://example.com)
:::

:::warning filled
这是一条警告信息，适合提醒风险或易错点。

1. 先核对配置里的 `token`
2. 再确认环境变量是否已注入
:::

## GitHub 提示块

README 里常用的 GitHub alerts 语法同样可用，在 GitHub 与文档站显示一致。`NOTE` / `TIP` 为提示，`IMPORTANT` 为提示色块，`WARNING` 为警告，`CAUTION` 为警告色块：

> [!NOTE]
> 补充说明，读者略过也不影响理解。

> [!TIP]
> 能让事情更顺利的小建议。

> [!IMPORTANT]
> 达成目标必须知道的信息。

> [!WARNING]
> 需要立即注意的风险。

> [!CAUTION]
> 某些操作可能带来的负面后果。

## Tabs 分栏

:::tabs
````markdown Linux
在 Linux 上安装：

```bash
curl -fsSL https://example.com/install.sh | sh
```
````
````markdown Android
在 Android 上打开应用设置，启用 Subnet routing。
````
:::

栏内若再写 `:::tip` / `:::playground` 等容器，外层需加长冒号，否则内层结束标记会提前关掉 tabs：

::::tabs
````markdown Demo
:::tip
可嵌套提示与普通代码块。
:::
````
::::

## Playground 基础示例

:::playground
<!--
<config lang="json5">
{
	views: ['runtime'],
	title: '基础示例',
}
</config>
-->
```vue
<template>
	<Button @click="expanded = !expanded">切换高度</Button>
	<div v-if="expanded" style="height: 220px">展开的内容</div>
</template>
<script setup>
import { ref } from 'vue';
import { Button } from '@deot/vc';

const expanded = ref(false);
</script>
```
:::

## 响应式运行时尺寸

:::playground
<!--
<config lang="json5">
{
	viewport: 'auto',
	viewportOptions: ['auto', 375, [375, 667], 768],
}
</config>
-->
```vue
<template>
	<div class="viewport-demo">
		当前内容会在 375px 视口下切换为移动端布局
	</div>
</template>

<style>
.viewport-demo {
	padding: 16px;
	background: #e8eef8;
}

@media (max-width: 400px) {
	.viewport-demo {
		color: #fff;
		background: #5495f6;
	}
}
</style>
```
:::

## 仅文件预览

:::playground
<!--
<config lang="json5">
{
	entry: 'main.js',
	views: ['files'],
}
</config>
-->
```js main.js
import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#app');
```

```vue App.vue
<script setup>
import { message } from './message.js';
</script>

<template>
	<h2>{{ message }}</h2>
</template>
```

```js message.js
export const message = 'Hello from RUNTIME files';
```
:::

## 文件预览 / 运行时预览

:::playground
<!--
<config lang="json5">
{
	entry: 'App.vue',
	views: ['files', 'runtime'],
}
</config>
-->
```vue App.vue
<script setup>
import Child from './Child.vue';
</script>

<template>
	<Child label="Imported child component" />
</template>
```

```vue Child.vue
<script setup>
defineProps({ label: String });
</script>

<template>
	<strong>{{ label }}</strong>
</template>
```
:::

## 运行时预览 / 文件预览

:::playground
<!--
<config lang="json5">
{
	entry: 'App.vue',
	views: ['runtime', 'files'],
}
</config>
-->
```vue App.vue
<script setup>
import Child from './Child.vue';
</script>

<template>
	<Child label="Runtime first" />
</template>
```

```vue Child.vue
<script setup>
defineProps({ label: String });
</script>

<template>
	<strong>{{ label }}</strong>
</template>
```
:::

## 固定高度运行时预览

:::playground
<!--
<config lang="json5">
{
	views: ['runtime'],
	style: 'height:200px',
	previewScroller: true,
}
</config>
-->
```vue
<template>
	<div style="height: 320px">固定 200px，内部可滚动</div>
</template>
```
:::

## 在线 SCSS

Vue SFC 的 `<style lang="scss">` 和独立 `.scss` 文件会在浏览器里编译。`_partial.scss` 只作为 `@use` 依赖，不会单独注入预览。

:::playground
<!--
<config lang="json5">
{
	entry: 'App.vue',
	views: ['runtime', 'files'],
}
</config>
-->
```vue App.vue
<template>
	<p class="scss-box">SCSS playground</p>
</template>

<style lang="scss">
@use './variables' as *;

.scss-box {
	color: $accent;
	padding: 8px;
}
</style>
```

```scss _variables.scss
$accent: #c2410c;
```

```scss theme.scss
.scss-box {
	font-weight: 600;
}
```
:::

## 普通代码块

```vue
<script setup>
defineProps({ label: String });
</script>

<template>
	<strong>{{ label }}</strong>
</template>
```

:::playground
<!--
<config lang="json5">
{
	expandable: true,
	local: false
}
</config>
-->
```vue
<template>
	<Button type="primary" @click="handleClick">Open Modal</Button>
	<Modal v-model="isActive" title="Demo">Modal content</Modal>
</template>
<script setup>
import { ref, inject } from 'vue';
import { Button, Modal } from '@deot/vc';

const playground = inject('docs:playground');
const isActive = ref(false);

const handleClick = playground.run(560, { visible: isActive });
</script>
```
:::

## 直接渲染

直接渲染是 Playground 的默认方式，不使用 iframe，在当前文档里编译同一段代码。`docs:playground.run` 不会撑开预览高度。上面的示例通过 `local: false` 改回 iframe，才能按传入高度展开。

:::playground
```vue
<template>
	<Button type="primary" @click="handleClick">Open Modal</Button>
	<Modal v-model="isActive" title="Demo">Modal content</Modal>
</template>
<script setup>
import { ref, inject } from 'vue';
import { Button, Modal } from '@deot/vc';

const playground = inject('docs:playground');
const isActive = ref(false);

const handleClick = playground.run(560, { visible: isActive });
</script>
```
:::

## 站点默认值

`window.$docs.components.playground` 是所有 Playground 的默认配置，块内配置按键覆盖，数组整体替换。例如让桌面示例都显示运行时和文件两个视图：

```js
window.$docs = {
	components: {
		playground: {
			views: ['runtime', 'files']
		}
	}
};
```

`mobileDefaults` 只在块开启 `mobile`（且没有 `styleless`）时合并，桌面示例不受影响，块内配置仍然优先。`previewVariables` 与块按 `name` 合并：同名整条替换，新名字追加在后面，块里写 `previewVariables: []` 可以清空。其他数组整体替换。

```js
window.$docs = {
	components: {
		playground: {
			mobileDefaults: {
				previewVariables: [{
					name: '--rem',
					label: '屏宽',
					values: ['auto', { label: '375', value: '0.5px' }, { label: '480', value: '0.64px' }],
					default: '0.5px'
				}]
			}
		}
	}
};
```

这样移动端示例只写 `mobile: true` 就带上 `--rem` 底栏；需要额外变量时在块里写 `previewVariables: [{ name: '--gap', … }]`，`--rem` 会保留。

`previewVariableLinks` 声明底栏变量与组件库变量的联动，默认值对应 `@deot/vc` 的 750 稿：`--rem` 生效时把 `--vc-rem` 改写为 `var(--rem)`；local 移动端选 `auto` 时按预览列宽度计算。其他组件库可以换成自己的变量，写 `false` 关闭：

```js
window.$docs = {
	components: {
		playground: {
			previewVariableLinks: [{
				source: '--rem',
				target: '--vc-rem',
				auto: 'min(calc(100cqw / 750), 0.64px)'
			}]
		}
	}
};
```

`mobile: true` 的块会忽略 `views`，始终是代码和预览分栏；但块内写了非法的 `views` 仍会报错。

## 移动端分栏

左代码、右预览，整块最高 640px。容器窄于 720px 时改为上预览、下代码。底栏切换 `--rem`，预览根会同时重写 `--vc-rem`。`values` 的项可以写成 `{ label, value }`，底栏显示 `label`（下例显示屏宽），`default` 仍写 value。

分栏高度固定：`docs:playground.run(height, …)` 不改变高度，直接调用回调（或把 `visible` 置为 `true`），local 与 iframe 一致。`views`、`expandable` 在分栏下不生效。

预览列默认上下留出 12px（外框圆角半径）、左右为 0，内容横向铺满且不会被圆角裁切，无需再写 `previewInset: [12, 0]`。`previewInset` 只在需要别的留白时才写，写了就整体替换默认值。

:::playground
<!--
<config lang="json5">
{
	title: '移动端',
	mobile: true,
	previewVariables: [{
		name: '--rem',
		label: '屏宽',
		values: [
			'auto',
			{ label: '375', value: '0.5px' },
			{ label: '414', value: '0.552px' },
			{ label: '480', value: '0.64px' },
			'1px'
		],
		default: '0.5px'
	}, {
		name: '--gap',
		label: 'gap',
		values: ['8px', '16px', '24px'],
		default: '16px'
	}, {
		name: '--padding',
		label: 'padding',
		values: ['12px', '24px', '32px'],
		default: '24px'
	}, {
		name: '--box',
		label: 'box',
		values: ['#dbeafe', '#dcfce7', '#fee2e2'],
		default: '#dbeafe'
	}]
}
</config>
-->
```vue
<template>
	<div class="mobile-demo">
		<p class="mobile-demo__box">列宽 {{ label }}</p>
		<p v-for="item in rows" :key="item">第 {{ item }} 行，用来撑出预览滚动。</p>
	</div>
</template>
<script setup>
const label = 'local';
const rows = Array.from({ length: 24 }, (_, index) => index + 1);
</script>
<style>
.mobile-demo {
	display: flex;
	flex-direction: column;
	gap: var(--gap, calc(var(--vc-rem) * 16));
}
.mobile-demo__box {
	width: calc(var(--vc-rem) * 400);
	margin: 0;
	padding: var(--padding, calc(var(--vc-rem) * 24));
	background: var(--box, #dbeafe);
}
</style>
```
:::

## 移动端弹层

local 移动端分栏会把预览区作为 `position: fixed` 的包含块，并在预览区内、滚动区外提供一个弹层节点，带着预览根的 CSS 变量（如 `--vc-rem`）和样式作用域。示例里通过 `inject('docs:playground').overlay` 拿到它，可以直接写 `<Teleport :to="playground.overlay">`。

命令式弹层没有组件上下文，由站点配置 `components.playground.overlay.setup` 接入。它在外部模块加载完、示例代码执行前调用；同页带适配器的移动端预览共享一份外部模块，用户开始操作另一个预览时会再调用一次，所以全局配置总是指向正在操作的预览。会改写模块全局配置的示例可写 `options: { isolate: true }` 单独执行一份。返回的函数在重新运行、切换示例和卸载时调用：

```js
window.$docs = {
	components: {
		playground: {
			overlay: {
				setup({ element, modules }) {
					const vc = modules['@deot/vc'];
					if (!vc?.VcInstance) return;
					vc.VcInstance.configure({ Portal: { ...vc.VcInstance.options.Portal, element } });
					return () => vc.Portal?.clearAll?.();
				}
			}
		}
	}
};
```

没有接入适配器的第三方弹层仍然挂到 `body`，位置铺满整页；在预览操作后 1 秒内出现的节点会带上预览根的变量和样式作用域，预览销毁时一并移除。需要精确收在手机框内时，接入适配器或改用 `local: false`。

下面的示例不写 `local: false`，提示会出现在右侧预览列里：

:::playground
<!--
<config lang="json5">
{
	title: '移动端弹层',
	mobile: true
}
</config>
-->
```vue
<template>
	<div class="overlay-demo">
		<Button @click="handleToast">显示提示</Button>
	</div>
</template>
<script setup>
import { Button, MToast } from '@deot/vc';

const handleToast = () => {
	MToast.info({ content: '提示收在预览列里', duration: 1500 });
};
</script>
<style>
.overlay-demo {
	padding: calc(var(--vc-rem) * 32);
}
</style>
```
:::

## 配置校验

写错的配置不会打断示例，但会给出警告：未知键（附最接近的键名）、mobile 下不生效的键、不是合法 JSON5 的 `<config>`。警告总会输出到 `console.warn`，开发模式下还会显示在示例上方。站点配置 `components.playground` 里的未知键同样会在控制台提示。`views` 等取值非法时仍按原样报 `PLAYGROUND: …` 错误。

CI 里可以用 `doc check`（本仓库为 `npm run cli:check`）逐页挂载全部示例：它会收集编译错误、运行时错误、`console.error` 和未处理的 Promise 拒绝，按「文件:行号 「标题」」输出，有错误时以非零退出码结束；`--strict` 时警告也算失败。直接渲染的示例里，未处理的拒绝和 `console.error` 也会显示在预览上方。

下面的示例同时写了 `mobile: true` 与 `expandable: true`，开发模式下能看到「mobile 下 expandable 不生效」的提示：

:::playground
<!--
<config lang="json5">
{
	title: '配置警告',
	mobile: true,
	expandable: true
}
</config>
-->
```vue
<template>
	<p>expandable 在移动端分栏下不生效</p>
</template>
```
:::
