import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { getDefaultLanguage } from './resolver';
import { getDocsConfig } from './runtime';

/**
 * 当前路由语言；路由未带语言时回退站点配置的首个语言，而不是写死 `zh-CN`。
 * @returns 当前语言的计算属性。
 */
export const useRouteLang = () => {
	const route = useRoute();
	return computed(() => String(route.params.lang || getDefaultLanguage(getDocsConfig())));
};
