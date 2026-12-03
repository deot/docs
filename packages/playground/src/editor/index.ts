import { defineAsyncComponent } from 'vue';
import { Portal } from '@deot/vc';

// CodeMirror 只在打开编辑器时加载，不进入首屏包。
const EditorWrapper = defineAsyncComponent(() => import('./editor.vue'));

export type { EditorFilesChange, EditorFilesChangeAction } from './types';

export const Editor = new Portal(EditorWrapper, {
	aliveRegExp: { className: /(PORTAL_TAG_DISABLE)/ },
});
