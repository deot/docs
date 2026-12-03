export interface HistoryEntry {
	label: string;
	/**
	 * 连续输入合并键。600ms 内相同 mergeKey 只保留最后一次 redo。
	 */
	mergeKey?: string;
	createdAt: number;
	undo: () => void;
	redo: () => void;
}

/**
 * 文档命令历史栈。连续字段输入通过 mergeKey 合并，避免每个字符复制整篇文档。
 */
export class HistoryStack {
	private entries: HistoryEntry[] = [];
	private cursor = 0;
	private limit: number;
	private onChange?: () => void;

	/**
	 * @param limit 最多保留的历史条数。
	 * @param onChange 每次执行、撤销或重做实际改动文档后调用。
	 */
	constructor(limit = 100, onChange?: () => void) {
		this.limit = Math.max(1, limit);
		this.onChange = onChange;
	}

	get canUndo() {
		return this.cursor > 0;
	}

	get canRedo() {
		return this.cursor < this.entries.length;
	}

	clear() {
		this.entries = [];
		this.cursor = 0;
	}

	push(entry: HistoryEntry) {
		this.entries.splice(this.cursor);
		const previous = this.entries.at(-1);
		if (
			entry.mergeKey
			&& previous?.mergeKey === entry.mergeKey
			&& entry.createdAt - previous.createdAt <= 600
		) {
			previous.redo = entry.redo;
			previous.createdAt = entry.createdAt;
			this.cursor = this.entries.length;
			return;
		}
		this.entries.push(entry);
		if (this.entries.length > this.limit) this.entries.shift();
		this.cursor = this.entries.length;
	}

	execute(entry: Omit<HistoryEntry, 'createdAt'>) {
		const value = { ...entry, createdAt: Date.now() };
		value.redo();
		this.push(value);
		this.onChange?.();
	}

	undo() {
		if (!this.canUndo) return;
		this.cursor -= 1;
		this.entries[this.cursor].undo();
		this.onChange?.();
	}

	redo() {
		if (!this.canRedo) return;
		this.entries[this.cursor].redo();
		this.cursor += 1;
		this.onChange?.();
	}
}
