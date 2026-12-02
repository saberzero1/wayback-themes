import { type App, Modal, Setting } from 'obsidian';

export interface ConfirmOptions {
	title: string;
	message: string;
	confirmText: string;
	/** Style the confirm button as destructive. */
	warning?: boolean;
}

class ConfirmModal extends Modal {
	private confirmed = false;

	constructor(
		app: App,
		private readonly options: ConfirmOptions,
		private readonly resolve: (confirmed: boolean) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.options.title);
		this.contentEl.createEl('p', { text: this.options.message });
		new Setting(this.contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close()),
			)
			.addButton((button) => {
				button.setButtonText(this.options.confirmText).onClick(() => {
					this.confirmed = true;
					this.close();
				});
				// setDestructive() needs Obsidian 1.13 and setWarning() is
				// deprecated, so apply the warning style directly.
				if (this.options.warning)
					button.buttonEl.addClass('mod-warning');
				else button.setCta();
			});
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.confirmed);
	}
}

/** Asks the user to confirm; resolves to false if they cancel or dismiss. */
export function confirm(app: App, options: ConfirmOptions): Promise<boolean> {
	return new Promise((resolve) =>
		new ConfirmModal(app, options, resolve).open(),
	);
}
