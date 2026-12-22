import { Task } from '@deot/helper-scheduler';

type ScheduledRequest = (() => Promise<unknown>) & { priority: number };

export type ScheduledResult<T> = Promise<T> & {
	/**
	 * 仅当任务仍在共享队列等待时提升优先级。
	 */
	setPriority: (priority: number) => void;
};

/**
 * 所有 Gateway 请求共用的、支持优先级的并发边界。
 * 队列按优先级升序排列，空闲槽位从队尾取最高优先级任务；
 * 同优先级保持入队顺序，后入队的先执行。
 */
export class RequestScheduler {
	private queue: ScheduledRequest[] = [];

	private active = 0;

	constructor(private concurrency: number) {}

	setConcurrency(value: number) {
		this.concurrency = Math.max(1, value);
		this.pump();
	}

	schedule<T>(run: () => Promise<T>, priority = 0) {
		let task!: ScheduledRequest;
		const promise = new Promise<T>((resolve, reject) => {
			task = Object.assign(
				async () => {
					try {
						resolve(await run());
					} catch (error) {
						reject(error);
					}
				},
				{ priority }
			);
			this.queue.push(task);
			this.queue.sort((a, b) => a.priority - b.priority);
			this.pump();
		});
		return Object.assign(promise, {
			setPriority: (nextPriority: number) => {
				if (!this.queue.includes(task) || nextPriority <= task.priority) return;
				task.priority = nextPriority;
				this.queue.sort((a, b) => a.priority - b.priority);
			}
		}) as ScheduledResult<T>;
	}

	private pump() {
		while (this.active < this.concurrency && this.queue.length) {
			const task = this.queue.pop()!;
			this.active++;
			void Promise.resolve()
				.then(() => task())
				.finally(() => {
					this.active--;
					this.pump();
				});
		}
	}
}

export const toTask = <T>(fn: () => Promise<T>) => {
	const task = Task.of(undefined).map(fn);
	task.start();
	return task;
};
