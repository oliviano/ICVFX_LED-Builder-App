import { create } from 'zustand';

/** Which side-panel tab is showing. Kept outside the panel so menus can switch it. */
export const useSidebarTab = create<{ tab: string }>(() => ({ tab: 'layout' }));
export const showSidebarTab = (tab: string) => useSidebarTab.setState({ tab });
