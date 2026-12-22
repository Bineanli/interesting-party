/**
 * Douyin "sidebar revisit" capability, mandatory for mini game uploads: detect launches from the
 * Douyin home sidebar and send players there with `tt.navigateToScene`.
 * https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/open-ability/Introduction-for-tech
 */

interface LaunchInfo {
    readonly launch_from?: string;
    readonly location?: string;
}

interface SceneFailure {
    readonly errMsg: string;
}

interface TtSidebarApi {
    getLaunchOptionsSync(): LaunchInfo;
    onShow(callback: (info: LaunchInfo) => void): void;
    checkScene(options: { scene: 'sidebar'; success: (result: { isExist: boolean }) => void; fail: (failure: SceneFailure) => void }): void;
    navigateToScene(options: { scene: 'sidebar'; success: () => void; fail: (failure: SceneFailure) => void }): void;
}

function isSidebarLaunch(info: LaunchInfo): boolean {
    return info.launch_from === 'homepage' && info.location === 'sidebar_card';
}

export class DouyinSidebar {
    private fromSidebar: boolean;
    private rewardClaimed = false;

    constructor(private readonly api: TtSidebarApi) {
        this.fromSidebar = isSidebarLaunch(api.getLaunchOptionsSync());
        api.onShow((info) => {
            this.fromSidebar = isSidebarLaunch(info);
        });
    }

    /** Whether the current Douyin host has a sidebar to send players to. */
    isSupported(): Promise<boolean> {
        return new Promise((resolve, reject) => {
            this.api.checkScene({
                scene: 'sidebar',
                success: (result) => resolve(result.isExist),
                fail: (failure) => reject(new Error(`tt.checkScene({ scene: "sidebar" }) failed: ${failure.errMsg}`)),
            });
        });
    }

    canClaimReward(): boolean {
        return this.fromSidebar && !this.rewardClaimed;
    }

    isRewardClaimed(): boolean {
        return this.rewardClaimed;
    }

    claimReward(): void {
        if (!this.canClaimReward()) {
            throw new Error(`Sidebar reward is not claimable: fromSidebar=${this.fromSidebar}, rewardClaimed=${this.rewardClaimed}`);
        }
        this.rewardClaimed = true;
    }

    openSidebar(): Promise<void> {
        return new Promise((resolve, reject) => {
            this.api.navigateToScene({
                scene: 'sidebar',
                success: () => resolve(),
                fail: (failure) => reject(new Error(`tt.navigateToScene({ scene: "sidebar" }) failed: ${failure.errMsg}`)),
            });
        });
    }
}

declare const tt: TtSidebarApi;

/** Created at script load so cold and hot sidebar launches are both observed; null outside Douyin. */
export const douyinSidebar: DouyinSidebar | null = typeof tt === 'undefined' ? null : new DouyinSidebar(tt);
