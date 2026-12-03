/**
 * dsh-ui-split-pane — host loader entry.
 *
 * Browser-only plugin: the host row contributes nothing. The client half ships
 * through `exports["./client"]` and the package.json `dsh.client` declaration.
 * The plugin only reads the rendered Conversation DOM and never touches Session,
 * Workspace or host state.
 *
 * @module dsh-ui-split-pane
 */

/** Host plugin body — contributes nothing host-side. */
export function apply() {}
