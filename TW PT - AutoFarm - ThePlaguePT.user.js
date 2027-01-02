// ==UserScript==
// @name         TW PT - AutoFarm - ThePlaguePT
// @namespace    theplaguept.tw.autofarm
// @version      1.7.11
// @description  AutoFarm pelo Assistente de Saque ou pela Praça de Reuniões, cruzando mapa e relatórios.
// @author       ThePlaguePT
// @icon         https://i.imgur.com/JXzrSKy.jpeg
// @match        *://*/game.php*
// @include      *://*.tribalwars.*/game.php*
// @homepageURL  https://github.com/ThePlaguePT/TribalWars-Scripts
// @supportURL   https://github.com/ThePlaguePT/TribalWars-Scripts/issues
// @updateURL    https://raw.githubusercontent.com/ThePlaguePT/TribalWars-Scripts/main/TW%20PT%20-%20AutoFarm%20-%20ThePlaguePT.user.js
// @downloadURL  https://raw.githubusercontent.com/ThePlaguePT/TribalWars-Scripts/main/TW%20PT%20-%20AutoFarm%20-%20ThePlaguePT.user.js
// @grant        GM_openInTab
// @grant        unsafeWindow
// @grant        window.close
// @run-at       document-idle
// @noframes
// ==/UserScript==

((window, closeCurrentTab) => {
    'use strict';

    if (window.top !== window.self || !/\/game\.php$/i.test(window.location.pathname)) return;
    if (window.__twPtAutoFarm) return;

    const APP = Object.freeze({
        name: 'TW PT - AutoFarm - ThePlaguePT',
        shortName: 'TW PT - AutoFarm',
        version: '1.7.11',
        id: 'twPtAutoFarm',
        buttonId: 'auto-farm-a-toggle',
        toolbarId: 'tp-theplaguept-script-bar',
        toolbarStyleId: 'tp-theplaguept-script-bar-style',
        styleId: 'twPtAutoFarm-style',
        statusId: 'twPtAutoFarm-worker-status',
        settingsId: 'twPtAutoFarm-settings',
        settingsToggleId: 'twPtAutoFarm-settings-toggle',
        workerHeartbeatMs: 3000,
        workerFreshMs: 90000,
        monitorMs: 2500,
        defaultAttackMs: 650,
        minAttackMs: 223,
        idlePollMs: 2500,
        requestTimeoutMs: 25000,
        impactSafetyMs: 1000,
        activeSyncMs: 15000,
        activeSyncGraceMs: 30000,
        workerLaunchGraceMs: 120000,
        commandRateWindowMs: 1000,
        commandRateMaximum: 5,
        commandRateSafetyMs: 30,
        captchaResumeMs: 2000,
        captchaObserveDebounceMs: 80,
        spyHistoryMs: 365 * 24 * 60 * 60 * 1000,
        reportPageLimit: 20,
        reportScanLimit: 1000,
        mapReportPageLimit: 40,
        mapReportScanLimit: 2000,
        reportDetailsCacheLimit: 2200,
        wallReportWaitMs: 24 * 60 * 60 * 1000,
        wallReportRefreshMs: 15000,
    });
    const APP_DISPLAY_TITLE = `${APP.name} v${APP.version}`;
    const UNIT_MINUTES_PER_FIELD = Object.freeze({
        spear: 18,
        sword: 22,
        axe: 18,
        archer: 18,
        spy: 9,
        light: 10,
        marcher: 10,
        heavy: 11,
        ram: 30,
        catapult: 30,
        knight: 10,
        snob: 35,
    });
    const FARM_UNITS = Object.freeze({
        spear: 'Lanceiros', sword: 'Espadachins', axe: 'Bárbaros', archer: 'Arqueiros',
        spy: 'Batedores', light: 'Cavalaria ligeira', marcher: 'Arqueiros a cavalo',
        heavy: 'Cavalaria pesada', ram: 'Aríetes', catapult: 'Catapultas', knight: 'Paladino',
    });
    const FARM_MODES = Object.freeze({
        rally: 'Praça de Reuniões',
        assistant: 'Assistente de Saque',
    });
    const FARM_SCREENS = Object.freeze({
        rally: 'place',
        assistant: 'am_farm',
    });
    const REPORT_MARKERS = [
        '[data-report-color]', '.report_dot', '[class*="report_dot"]',
        '[class*="report-icon"]', '[class*="report_icon"]', 'img[src*="/dots/"]',
        'img[src*="dot_"]', 'img[src*="dot-"]', 'img[src*="/report/"]', 'img[src*="/reports/"]',
        '[style*="/dots/"]',
    ].join(',');

    const world = getWorld();
    const tabId = makeId();
    const keys = Object.freeze({
        enabled: `twPtAutoFarm.v1.${world}.enabled`,
        worker: `twPtAutoFarm.v1.${world}.worker`,
        workerOpening: `twPtAutoFarm.v1.${world}.workerOpening`,
        workerNotice: `twPtAutoFarm.v1.${world}.workerNotice`,
        settings: `twPtAutoFarm.v1.${world}.settings`,
        settingsCollapsed: `twPtAutoFarm.v1.${world}.settingsCollapsed`,
        run: `twPtAutoFarm.v1.${world}.run`,
        spyHistory: `twPtAutoFarm.v1.${world}.spyHistory`,
        activeAttacks: `twPtAutoFarm.v1.${world}.activeAttacks`,
        activeSyncAt: `twPtAutoFarm.v1.${world}.activeSyncAt`,
        unitSpeed: `twPtAutoFarm.v1.${world}.unitSpeed`,
        captchaPause: `twPtAutoFarm.v1.${world}.captchaPause`,
        reportTargets: `twPtAutoFarm.v1.${world}.reportTargets`,
        assistantPages: `twPtAutoFarm.v1.${world}.assistantPages`,
        wallJobs: `twPtAutoFarm.v1.${world}.wallJobs`,
    });
    const DEFAULT_SETTINGS = Object.freeze({
        schema: 16,
        general: {
            attackIntervalMs: 650,
            roundPauseSeconds: 60,
        },
        farm: {
            mode: 'rally',
            groupId: '0',
            radius: 20,
        },
        models: {
            a: defaultModel(true),
            b: defaultModel(true),
            c: defaultModel(false),
        },
        spy: {
            enabled: false,
            scoutsPerVillage: 1,
            lightPerVillage: 0,
            radius: 50,
            maxAttacks: 25,
            intervalMs: 650,
        },
        wallBreaker: {
            enabled: false,
            profile: 'offensive',
            siege: 'ram',
            radius: 50,
        },
    });
    const workerWindowName = `TW_PT_AutoFarm_${world}`;
    const workerLockName = `twPtAutoFarm-worker-${world}`;
    const workerUrlParameter = 'tp_af_worker';
    const workerOpenRetryMs = APP.workerLaunchGraceMs;

    const state = {
        button: null,
        panel: null,
        settingsPanel: null,
        settings: null,
        savedTimer: 0,
        farmTimer: 0,
        farmDueAt: 0,
        farmTimerToken: 0,
        farmRunning: false,
        farmGeneration: 0,
        roundTimer: 0,
        roundDueAt: 0,
        roundTimerToken: 0,
        roundPreparing: false,
        villagePreparing: false,
        groupsLoadGeneration: 0,
        recentCommandSends: [],
        farmSent: 0,
        settingsTimerInterval: 0,
        spyRunning: false,
        spyAbortController: null,
        unitSpeed: null,
        unitSpeedPromise: null,
        activeSyncAt: 0,
        activeSyncSourceId: '',
        activeSyncPromise: null,
        targetCommands: null,
        targetCommandsErrorShown: false,
        farmCommandHomeKeys: null,
        captchaPaused: sessionStorage.getItem(keys.captchaPause) === '1',
        captchaObserver: null,
        captchaCheckTimer: 0,
        captchaResumeTimer: 0,
        captchaReloadTimer: 0,
        mapLoad: null,
        wallReportLoad: null,
        assistantPageIndex: null,
        navigatingWorker: false,
        workerWindow: null,
        nextWorkerOpenAttemptAt: 0,
        closingWorker: false,
        monitorTimer: 0,
        heartbeatTimer: 0,
        fallbackLeaseTimer: 0,
        backgroundClock: null,
        backgroundClockUrl: '',
        lastHeartbeatAt: 0,
        lastRecoveryAt: 0,
        releaseLock: null,
        ownsWorker: false,
        acquiringWorker: false,
        duplicateWorker: false,
        popupBlocked: false,
        destroyed: false,
    };

    window.__twPtAutoFarm = Object.freeze({
        name: APP.name,
        version: APP.version,
        world,
        enable: () => enable(false),
        disable,
        openWorker: () => openWorker(true),
        isEnabled,
        getSettings: () => clone(state.settings || loadSettings()),
        getStatus: () => ({
            enabled: isEnabled(),
            captchaPaused: state.captchaPaused,
            world,
            farmPage: isFarmPage(),
            ownsWorker: state.ownsWorker,
            worker: readWorker(),
            farmSent: state.farmSent,
            run: readRunState(),
            activeAttacks: readActiveAttacks(),
        }),
    });

    ready(init);

    function init() {
        if (isManagedWorker()) {
            try {
                window.name = workerWindowName;
            } catch (_) {
                // O parâmetro do URL continua a identificar o separador de trabalho.
            }
        }
        state.settings = loadSettings();
        injectStyles();
        createButton();
        bindEvents();

        startBackgroundClock();
        startCaptchaProtection();
        startMonitor();

        if (isFarmSettingsPage() || isManagedWorker()) {
            createWorkerPanel();
            createModelsPanel();
            startSettingsTimer();
            if (!state.captchaPaused) loadWorldUnitSpeed();
        }

        if (isManagedWorker() && isEnabled() && !state.captchaPaused) {
            const mode = getOperatingFarmMode();
            const opening = readWorkerOpening();
            const wantedScreen = FARM_SCREENS[mode];
            const requestedScreen = isFreshWorkerOpening(opening)
                ? assistantUrl(opening.url)?.searchParams.get('screen')
                : null;
            if (!isFarmPage(mode) && (!isFarmSettingsPage() || requestedScreen === wantedScreen)) {
                stopForUnavailableFarmMode(mode);
            } else {
                startWorker();
            }
        }

        updateUi();
        if (isEnabled() && !state.captchaPaused && !isManagedWorker()) superviseWorker();
        console.info(`[${APP.shortName}] v${APP.version} carregado em ${world}.`);

        if (window.__autoFarmAController) {
            console.warn(
                `[${APP.shortName}] A versão antiga "Script Farm" também está ativa. ` +
                'Desativa-a no gestor de userscripts antes de testar este ficheiro novo.'
            );
        }
    }

    function bindEvents() {
        window.addEventListener('storage', event => {
            if (event.key === keys.settingsCollapsed && event.storageArea === localStorage) {
                renderSettingsDisclosure(event.newValue === '1');
            }
            if (event.key === keys.enabled) {
                if (isEnabled() && isManagedWorker() && !state.captchaPaused) {
                    startWorker();
                }
                if (isEnabled() && !isManagedWorker() && !state.captchaPaused) superviseWorker();
                if (!isEnabled()) {
                    stopWorker();
                    closeManagedWorkerWindow(100, false);
                }
                updateUi();
            }

            if (event.key === keys.worker) {
                updateUi();
                if (!isManagedWorker()) superviseWorker();
            }
            if (event.key === keys.workerNotice && !isManagedWorker() && event.newValue) {
                try {
                    const status = JSON.parse(event.newValue);
                    if (status?.reason) {
                        notify('error', String(status.reason));
                    }
                } catch (_) {
                    // Um estado inválido é simplesmente ignorado.
                }
            }
            if (event.key === keys.settings) {
                state.settings = loadSettings();
                renderSettingsUi();
                if (!state.captchaPaused) loadGroupsIntoPanel();
                if (state.ownsWorker && !state.captchaPaused) resumeRoundWorkflow();
            }
            if (event.key === keys.run) {
                renderModelCounts();
                renderGroupRoundStatus(readRunState()?.round);
                if (state.ownsWorker && !state.captchaPaused) resumeRoundWorkflow();
                if (!isManagedWorker() && !state.captchaPaused) superviseWorker();
            }
            if (event.key === keys.activeAttacks) {
                renderModelCounts();
                if (state.ownsWorker && !state.captchaPaused) resumeRoundWorkflow();
            }
        });

        window.addEventListener('beforeunload', destroy, { once: true });
        window.addEventListener('pagehide', destroy, { once: true });
        window.addEventListener('pageshow', recoverVisibleWork);
        window.addEventListener('focus', recoverVisibleWork);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) recoverVisibleWork();
        });
    }

    function recoverVisibleWork() {
        if (isManagedWorker()) recoverBackgroundWork();
        else superviseWorker();
    }

    function startBackgroundClock() {
        if (state.backgroundClock || typeof Worker !== 'function') return;
        try {
            const source = `setInterval(function(){postMessage(Date.now())},250);`;
            const blob = new Blob([source], { type: 'text/javascript' });
            const url = URL.createObjectURL(blob);
            const clock = new Worker(url, { name: `TW-PT-AutoFarm-${world}` });
            state.backgroundClock = clock;
            state.backgroundClockUrl = url;
            clock.addEventListener('message', handleBackgroundPulse);
            clock.addEventListener('error', () => stopBackgroundClock());
        } catch (error) {
            console.warn(
                `[${APP.shortName}] Relógio de segundo plano indisponível; ` +
                'mantida a recuperação normal do browser.',
                error
            );
            stopBackgroundClock();
        }
    }

    function stopBackgroundClock() {
        if (state.backgroundClock) {
            state.backgroundClock.removeEventListener('message', handleBackgroundPulse);
            state.backgroundClock.terminate();
            state.backgroundClock = null;
        }
        if (state.backgroundClockUrl) {
            URL.revokeObjectURL(state.backgroundClockUrl);
            state.backgroundClockUrl = '';
        }
    }

    function handleBackgroundPulse() {
        if (state.destroyed) return;
        const now = Date.now();

        if (
            state.ownsWorker &&
            isEnabled() &&
            now - state.lastHeartbeatAt >= APP.workerHeartbeatMs
        ) {
            publishHeartbeat();
        }

        if (
            state.farmTimer &&
            state.farmDueAt > 0 &&
            state.farmDueAt <= now &&
            !state.farmRunning
        ) {
            clearFarmTimer();
            Promise.resolve().then(runFarmStep);
        }

        if (state.roundTimer && state.roundDueAt > 0 && state.roundDueAt <= now) {
            clearRoundTimer();
            if (automationCanRun() && state.ownsWorker) scheduleRoundWait(ensureRunState());
        }

        if (automationCanRun() && now - state.lastRecoveryAt >= APP.monitorMs) {
            state.lastRecoveryAt = now;
            if (isManagedWorker()) recoverBackgroundWork();
            else superviseWorker();
        }
    }

    function recoverBackgroundWork() {
        if (!automationCanRun() || !state.ownsWorker) return;
        const run = ensureRunState();
        if (run.round.phase === 'waiting') {
            if (isManagedWorker()) closeManagedWorkerWindow(750);
            else if (!state.roundTimer) scheduleRoundWait(run);
            return;
        }
        if (!isFarmPage(run.round.mode)) return;
        if (['farming', 'breaking_walls'].includes(run.round.phase)) {
            if (!state.farmRunning && !state.farmTimer) scheduleFarmStep(50);
        }
    }

    function createButton() {
        document.getElementById(APP.buttonId)?.remove();

        const button = document.createElement('button');
        button.id = APP.buttonId;
        button.className = 'tp-theplaguept-script-bar-item';
        button.type = 'button';
        button.innerHTML = `
            <span class="auto-farm-a-launcher-icon">F</span>
            <span data-auto-farm-power role="switch" aria-checked="false"
                title="Ligar ou desligar o AutoFarm">&#x23FB;</span>
            <span data-auto-farm-countdown hidden></span>
        `;
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            const power = event.target?.closest?.('[data-auto-farm-power]');
            if (power) {
                if (isEnabled()) disable();
                else enable(false);
                return;
            }
            openWorker(true);
        });

        ensureToolbar().appendChild(button);
        state.button = button;
    }

    function ensureToolbar() {
        let toolbar = document.getElementById(APP.toolbarId);
        if (!toolbar) {
            toolbar = document.createElement('div');
            toolbar.id = APP.toolbarId;
            toolbar.setAttribute('aria-label', 'Botões ThePlaguePT');
            document.body.appendChild(toolbar);
        }
        return toolbar;
    }

    function injectStyles() {
        if (!document.getElementById(APP.toolbarStyleId)) {
            const sharedStyle = document.createElement('style');
            sharedStyle.id = APP.toolbarStyleId;
            sharedStyle.textContent = `
#tp-theplaguept-script-bar {
    position: fixed !important;
    top: 8px !important;
    left: 414px !important;
    right: auto !important;
    bottom: auto !important;
    z-index: 2147483647 !important;
    width: auto !important;
    min-width: 0 !important;
    height: 34px !important;
    display: flex !important;
    flex-direction: row !important;
    align-items: center !important;
    justify-content: flex-start !important;
    gap: 5px !important;
    padding: 0 8px !important;
    box-sizing: border-box !important;
    pointer-events: none !important;
    overflow: visible !important;
    transform: none !important;
}

#tp-theplaguept-script-bar > * {
    position: relative !important;
    top: auto !important;
    left: auto !important;
    right: auto !important;
    bottom: auto !important;
    transform: none !important;
    width: 30px !important;
    min-width: 30px !important;
    max-width: 30px !important;
    height: 28px !important;
    min-height: 28px !important;
    margin: 0 !important;
    flex: 0 0 30px !important;
    pointer-events: auto !important;
    overflow: visible !important;
}

#tp-theplaguept-script-bar > button,
#tp-theplaguept-script-bar > * > button {
    position: relative !important;
    top: auto !important;
    left: auto !important;
    right: auto !important;
    bottom: auto !important;
    transform: none !important;
    width: 30px !important;
    min-width: 30px !important;
    max-width: 30px !important;
    height: 28px !important;
    min-height: 28px !important;
    margin: 0 !important;
    padding: 0 !important;
    flex: 0 0 30px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0 !important;
    overflow: visible !important;
}

#tp-theplaguept-script-bar > button:hover,
#tp-theplaguept-script-bar > button:focus-visible,
#tp-theplaguept-script-bar > * > button:hover,
#tp-theplaguept-script-bar > * > button:focus-visible,
#tp-theplaguept-script-bar #tag-incomings-pt-panel:not(.ti-open) .ti-toggle:hover,
#tp-theplaguept-script-bar #tag-incomings-pt-panel:not(.ti-open) .ti-toggle:focus-visible,
#tp-theplaguept-script-bar > #tp-od-est-launcher:hover,
#tp-theplaguept-script-bar > #tp-od-est-launcher:focus-visible {
    width: 30px !important;
    min-width: 30px !important;
    max-width: 30px !important;
    padding: 0 !important;
    gap: 0 !important;
}

#tp-theplaguept-script-bar .tpdef-launcher-text,
#tp-theplaguept-script-bar .tw-alerts-toggle-label,
#tp-theplaguept-script-bar .ti-toggle-label,
#tp-theplaguept-script-bar .ra-tp-config-button-label,
#tp-theplaguept-script-bar [class$="-launcherLabel"],
#tp-theplaguept-script-bar [class$="-launcher-text"] {
    display: none !important;
    max-width: 0 !important;
    opacity: 0 !important;
}

#tp-theplaguept-script-bar #twHubTp-launcher { order: 10 !important; }
#tp-theplaguept-script-bar #tw-discord-alerts-ui { order: 20 !important; }
#tp-theplaguept-script-bar #tpDefLauncher { order: 30 !important; }
#tp-theplaguept-script-bar #tag-incomings-pt-panel { order: 40 !important; }
#tp-theplaguept-script-bar #tpMapMarker-launcher { order: 50 !important; }
#tp-theplaguept-script-bar #renomear-ataques-cores-theplaguept-config-button { order: 60 !important; }
#tp-theplaguept-script-bar #tpResumo24h-launcher { order: 70 !important; }
#tp-theplaguept-script-bar #tpconq-launcher { order: 80 !important; }
#tp-theplaguept-script-bar #twp-troop-summary-launcher { order: 85 !important; }
#tp-theplaguept-script-bar #auto-farm-a-toggle { order: 90 !important; }
#tp-theplaguept-script-bar #tp-od-est-launcher { order: 92 !important; }
#tp-theplaguept-script-bar #script-coleta-toggle { order: 94 !important; }

#tp-theplaguept-script-bar > .tp-theplaguept-script-bar-item[data-tp-title]::after {
    content: attr(data-tp-title) !important;
    position: absolute !important;
    left: 50% !important;
    top: 33px !important;
    transform: translateX(-50%) !important;
    display: none !important;
    white-space: nowrap !important;
    max-width: 360px !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    padding: 4px 8px !important;
    border: 1px solid #4f120f !important;
    border-radius: 2px !important;
    background: linear-gradient(to bottom, #f6dfaa, #d2a05a) !important;
    color: #2b1509 !important;
    font: bold 11px Verdana, Arial, sans-serif !important;
    text-shadow: 0 1px #fff !important;
    box-shadow: 0 2px 6px rgba(0,0,0,.55) !important;
    pointer-events: none !important;
    z-index: 2147483647 !important;
}

#tp-theplaguept-script-bar > .tp-theplaguept-script-bar-item[data-tp-title]:hover::after,
#tp-theplaguept-script-bar > .tp-theplaguept-script-bar-item[data-tp-title]:focus-within::after {
    display: block !important;
}

@media (max-width: 1919px) {
    #tp-theplaguept-script-bar {
        top: 50vh !important;
        left: max(12px, calc((100vw - 1220px) / 2 + 8px)) !important;
        right: auto !important;
        bottom: auto !important;
        width: 34px !important;
        min-width: 34px !important;
        height: auto !important;
        min-height: 0 !important;
        max-height: calc(100vh - 118px) !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 5px !important;
        padding: 8px 2px !important;
        transform: translateY(-50%) !important;
    }

    #tp-theplaguept-script-bar > #auto-farm-a-toggle::after,
    #tp-theplaguept-script-bar > #script-coleta-toggle::after,
    #tp-theplaguept-script-bar > .tp-theplaguept-script-bar-item[data-tp-title]::after {
        top: 50% !important;
        left: 38px !important;
        transform: translateY(-50%) !important;
    }

    #tp-theplaguept-script-bar [data-auto-farm-countdown],
    #tp-theplaguept-script-bar [data-script-coleta-countdown] {
        top: 50% !important;
        left: 38px !important;
        transform: translateY(-50%) !important;
    }
}
            `;
            (document.head || document.documentElement).appendChild(sharedStyle);
        }

        if (document.getElementById(APP.styleId)) return;
        const style = document.createElement('style');
        style.id = APP.styleId;
        style.textContent = `
            #${APP.toolbarId}>#${APP.buttonId}{order:90!important;position:relative!important;width:30px!important;min-width:30px!important;max-width:30px!important;height:28px!important;min-height:28px!important;margin:0!important;padding:0!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;border:1px solid #4f120f!important;border-radius:2px!important;background:linear-gradient(to bottom,#b33a34,#8f2420 55%,#681611)!important;box-shadow:inset 0 1px 0 #ffffff59,inset 0 -1px 0 #00000059,0 2px 5px #00000073!important;color:#fff!important;font:700 10px Verdana,Arial,sans-serif!important;text-shadow:1px 1px 1px #000!important;cursor:pointer!important;overflow:visible!important}
            #${APP.toolbarId}>#${APP.buttonId}.af-ligado{background:linear-gradient(to bottom,#5f9f3d,#3f7c27 55%,#28551a)!important}
            #${APP.toolbarId}>#${APP.buttonId}.af-verificacao{background:linear-gradient(to bottom,#d99a2b,#a86412 55%,#754006)!important}
            #${APP.toolbarId}>#${APP.buttonId}:hover,#${APP.toolbarId}>#${APP.buttonId}:focus-visible{filter:brightness(1.18)!important}
            #${APP.buttonId} .auto-farm-a-launcher-icon{display:block!important;line-height:26px!important}
            #${APP.buttonId} [data-auto-farm-power]{position:absolute!important;right:-7px!important;top:-7px!important;width:15px!important;height:15px!important;display:flex!important;align-items:center!important;justify-content:center!important;border:1px solid #4f120f!important;border-radius:50%!important;background:#a92d27!important;color:#fff!important;font:bold 10px/13px Arial,sans-serif!important;text-shadow:0 1px #000!important;box-shadow:0 1px 3px #0009!important;cursor:pointer!important;pointer-events:auto!important;z-index:4!important}
            #${APP.buttonId}.af-ligado [data-auto-farm-power]{background:#3f8a29!important}
            #${APP.buttonId}.af-verificacao [data-auto-farm-power]{background:#c27b16!important}
            #${APP.buttonId} [data-auto-farm-power]:hover{filter:brightness(1.25)!important}
            #${APP.buttonId} [data-auto-farm-countdown]{position:absolute!important;display:none!important;top:31px!important;left:50%!important;transform:translateX(-50%)!important;min-width:46px!important;padding:3px 5px!important;border:1px solid #4f120f!important;border-radius:2px!important;background:linear-gradient(to bottom,#f6dfaa,#d2a05a)!important;color:#2b1509!important;font:bold 10px Verdana,Arial,sans-serif!important;line-height:13px!important;text-align:center!important;text-shadow:0 1px #fff!important;box-shadow:0 2px 5px #0008!important;white-space:nowrap!important;pointer-events:none!important;z-index:2147483647!important}
            #${APP.buttonId} [data-auto-farm-countdown][hidden]{display:none!important}
            #${APP.buttonId}:hover [data-auto-farm-countdown]:not([hidden]),#${APP.buttonId}:focus-visible [data-auto-farm-countdown]:not([hidden]){display:block!important}
            #${APP.toolbarId}>#${APP.buttonId}::after{content:attr(data-tp-title);position:absolute!important;display:none!important;top:52px!important;left:50%!important;transform:translateX(-50%)!important;min-width:max-content!important;max-width:380px!important;padding:4px 8px!important;border:1px solid #4f120f!important;border-radius:2px!important;background:linear-gradient(to bottom,#f6dfaa,#d2a05a)!important;color:#2b1509!important;font:bold 11px Verdana,Arial,sans-serif!important;text-shadow:0 1px #fff!important;box-shadow:0 2px 6px #0008!important;white-space:nowrap!important;pointer-events:none!important;z-index:2147483647!important}
            #${APP.toolbarId}>#${APP.buttonId}:hover::after,#${APP.toolbarId}>#${APP.buttonId}:focus-visible::after{display:block!important}
            @media(max-width:1919px){
                #${APP.toolbarId}>#${APP.buttonId}::after,
                #${APP.buttonId} [data-auto-farm-countdown]{
                    top:50%!important;
                    left:38px!important;
                    transform:translateY(-50%)!important;
                }
            }
            #${APP.statusId}{margin:5px 0;padding:5px 9px;border:1px solid #c1a264;background:#f4e4b8;color:#3b260f;font:11px Verdana,Arial,sans-serif;box-sizing:border-box}
            #${APP.statusId} strong{margin-right:9px;color:#5d2d12}
            #${APP.statusId} [data-role="state"]{font-weight:bold}
            #${APP.statusId}[data-state="active"] [data-role="state"]{color:#287119}
            #${APP.statusId}[data-state="duplicate"] [data-role="state"],#${APP.statusId}[data-state="waiting"] [data-role="state"]{color:#9a5b0b}
            #${APP.statusId}[data-state="captcha"] [data-role="state"]{color:#a35c00}
            #${APP.statusId}[data-state="off"] [data-role="state"]{color:#8a1c17}
            #${APP.settingsId}{margin:6px 0 9px;border:1px solid #c8a86a;background:#f6e8bd;color:#3c2a14;font:11px Verdana,Arial,sans-serif;box-sizing:border-box}
            #${APP.settingsId} *{box-sizing:border-box}
            #${APP.settingsId} .af-settings-title{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;padding:6px 10px;background:linear-gradient(to bottom,#f9edca,#f0dca8);font:17px Georgia,'Times New Roman',serif;color:#3d2915}
            #${APP.settingsId} .af-settings-title small{font:10px Verdana,Arial,sans-serif;color:#80643b}
            #${APP.settingsId} .af-settings-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}
            #${APP.settingsId} .af-settings-disclosure{min-height:25px;padding:3px 8px;border:1px solid #c5a66a;border-radius:3px;background:#fff2cf;color:#68461c;font:bold 10px Verdana,Arial,sans-serif;cursor:pointer}
            #${APP.settingsId} .af-settings-disclosure:hover{background:#f6dfa6}
            #${APP.settingsId} .af-settings-disclosure:focus-visible{outline:2px solid #785525;outline-offset:2px}
            #${APP.settingsId} .af-settings-timer{display:inline-flex;align-items:center;justify-content:center;min-width:112px;height:25px;padding:3px 7px;border:1px solid #c5a66a;border-radius:3px;background:#f3dfae;color:#77552a;font:bold 9px Verdana,Arial,sans-serif;white-space:nowrap}
            #${APP.settingsId} .af-settings-toggle{min-width:74px;height:27px;padding:3px 10px;border:1px solid #4f120f;border-radius:3px;background:linear-gradient(#b33a34,#8f2420 55%,#681611);box-shadow:inset 0 1px #ffffff59,0 1px 3px #0005;color:#fff;font:bold 11px Verdana,Arial,sans-serif;text-shadow:1px 1px #000;cursor:pointer}
            #${APP.settingsId} .af-settings-toggle.af-ligado{background:linear-gradient(#5f9f3d,#3f7c27 55%,#28551a)}
            #${APP.settingsId} .af-settings-toggle.af-verificacao{background:linear-gradient(#d99a2b,#a86412 55%,#754006)}
            #${APP.settingsId} .af-settings-toggle:hover,#${APP.settingsId} .af-settings-toggle:focus-visible{filter:brightness(1.15)}
            #${APP.settingsId} .af-models-wrap{padding:8px;border-top:1px solid #d3b97d}
            #${APP.settingsId} [data-role="settings-content"][hidden]{display:none}
            #${APP.settingsId} .af-section-title{display:flex;align-items:center;gap:8px;margin:0 0 6px;color:#75501f;font-weight:bold;letter-spacing:1.2px}
            #${APP.settingsId} .af-section-title::after{content:'';height:1px;flex:1;background:#b99658}
            #${APP.settingsId} .af-model-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
            #${APP.settingsId} .af-model-card{min-width:0;border:1px solid #c4a15d;border-radius:4px;background:#faefd0;box-shadow:0 1px 2px #70502024;overflow:hidden;transition:opacity .15s ease}
            #${APP.settingsId} .af-model-card.af-model-off{opacity:.56}
            #${APP.settingsId} .af-model-head{display:flex;align-items:center;gap:7px;min-height:32px;padding:4px 8px;border-bottom:1px solid #d3b778;background:#f8e8bc}
            #${APP.settingsId} .af-model-badge{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:1px solid #594325;border-radius:4px;background:linear-gradient(#7f6846,#3f3020);box-shadow:inset 0 1px #ffffff73,0 1px 2px #0005;color:#f8e8bd;font:bold 15px Georgia,serif;text-shadow:1px 1px #000}
            #${APP.settingsId} .af-model-name{font-weight:bold;font-size:12px;flex:1}
            #${APP.settingsId} .af-model-counters{display:flex;align-items:stretch;gap:4px}
            #${APP.settingsId} .af-model-count{min-width:78px;padding:2px 5px;border:1px solid #c5a66a;border-radius:5px;background:#f3dfae;color:#77552a;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;white-space:nowrap;line-height:10px}
            #${APP.settingsId} .af-model-count-label{font:normal 7px Verdana,Arial,sans-serif;text-transform:uppercase;letter-spacing:.15px}
            #${APP.settingsId} .af-model-count-value{font:bold 9px Verdana,Arial,sans-serif}
            #${APP.settingsId} .af-switch{display:inline-flex;align-items:center;gap:6px;cursor:pointer;user-select:none}
            #${APP.settingsId} .af-switch input{position:absolute;opacity:0;pointer-events:none}
            #${APP.settingsId} .af-switch-track{position:relative;width:32px;height:18px;border:1px solid #a37b35;border-radius:10px;background:#ecd8a5;box-shadow:inset 0 1px 2px #0003}
            #${APP.settingsId} .af-switch-track::after{content:'';position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#9a855b;box-shadow:0 1px 2px #0005;transition:left .14s ease,background .14s ease}
            #${APP.settingsId} .af-switch input:checked+.af-switch-track{background:#b48335}
            #${APP.settingsId} .af-switch input:checked+.af-switch-track::after{left:16px;background:#f5dfaa}
            #${APP.settingsId} .af-switch input:focus-visible+.af-switch-track{outline:2px solid #3777c7;outline-offset:1px}
            #${APP.settingsId} .af-model-body{padding:5px 8px 7px}
            #${APP.settingsId} .af-filter-row{display:grid;grid-template-columns:minmax(112px,1fr) 18px 52px;align-items:center;gap:5px;min-height:30px;border-bottom:1px dashed #dcc38b}
            #${APP.settingsId} .af-filter-label,#${APP.settingsId} .af-subtitle{color:#806037;font-weight:bold;font-size:10px;text-transform:uppercase;letter-spacing:.5px}
            #${APP.settingsId} .af-filter-label{display:flex;align-items:center;gap:5px;white-space:nowrap}
            #${APP.settingsId} .af-filter-label img{width:16px;height:16px;object-fit:contain}
            #${APP.settingsId} input[type="checkbox"]{width:15px;height:15px;margin:0;accent-color:#76501c;cursor:pointer}
            #${APP.settingsId} input[type="number"]{width:100%;height:24px;padding:2px 5px;border:1px solid #d2b275;border-radius:3px;background:#fffaf0;color:#3b2814;font:11px Verdana,Arial,sans-serif}
            #${APP.settingsId} input:disabled{cursor:not-allowed;opacity:.62;background:#f0e3bf}
            #${APP.settingsId} .af-subtitle{margin:5px 0 4px}
            #${APP.settingsId} .af-loot-types{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding-bottom:5px;border-bottom:1px dashed #dcc38b}
            #${APP.settingsId} .af-check-option{display:flex;align-items:center;gap:4px;min-height:24px;padding:3px 5px;border:1px solid #d4b777;border-radius:3px;background:#fff7df;font-weight:bold;font-size:10px;text-transform:uppercase;color:#77562d;cursor:pointer}
            #${APP.settingsId} .af-reports{display:grid;grid-template-columns:1fr 1fr;gap:4px}
            #${APP.settingsId} .af-report-option{position:relative;display:flex;align-items:center;gap:5px;min-height:24px;padding:3px 6px;border:1px solid #d8c28d;border-radius:3px;background:#eadcaf;color:#7b6743;cursor:pointer;user-select:none}
            #${APP.settingsId} .af-report-option.af-selected{border-color:#9c651b;background:#fff8e5;color:#3f2d18;font-weight:bold}
            #${APP.settingsId} .af-report-option input{position:absolute;opacity:0;pointer-events:none}
            #${APP.settingsId} .af-report-option:focus-within{outline:2px solid #3777c7;outline-offset:1px}
            #${APP.settingsId} .af-report-help{display:block;margin-top:4px;color:#87683d;font-size:8px;line-height:11px}
            #${APP.settingsId} .af-unit-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(46px,1fr));gap:4px;margin-bottom:5px}
            #${APP.settingsId} .af-unit-grid label{display:grid;justify-items:center;gap:2px}
            #${APP.settingsId} .af-unit-grid img{width:16px;height:16px;object-fit:contain}
            #${APP.settingsId} .af-mode-settings{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin-bottom:8px}
            #${APP.settingsId} .af-mode-settings label{display:flex;align-items:center;gap:8px;font-weight:bold}
            #${APP.settingsId} .af-mode-settings input[data-setting="farm.radius"]{width:64px}
            #${APP.settingsId} [data-direct-only][hidden]{display:none}
            #${APP.settingsId} .af-report-dot{width:11px;height:11px;flex:0 0 11px;border-radius:50%;box-shadow:inset 0 1px #fff8,0 1px 2px #0004}
            #${APP.settingsId} .af-blue{background:#2387e8}#${APP.settingsId} .af-green{background:#58bf38}#${APP.settingsId} .af-yellow{background:#ffd21a}#${APP.settingsId} .af-red{background:#df3c2c}
            #${APP.settingsId} .af-red-blue{background:linear-gradient(90deg,#df3c2c 0 50%,#2387e8 50%)}
            #${APP.settingsId} .af-red-yellow{background:linear-gradient(90deg,#df3c2c 0 50%,#ffd21a 50%)}
            #${APP.settingsId} .af-model-off .af-model-body{pointer-events:none}
            #${APP.settingsId} .af-general-wrap{margin-top:8px;padding-top:7px;border-top:1px solid #c6a767}
            #${APP.settingsId} .af-general-grid{display:grid;grid-template-columns:minmax(320px,390px) minmax(240px,320px);justify-content:start;gap:6px;max-width:716px}
            #${APP.settingsId} .af-general-field{min-height:32px;padding:3px 6px;border:1px solid #d1b475;border-radius:3px;background:#fff4d6;display:grid;grid-template-columns:minmax(96px,1fr) auto;align-items:center;gap:6px;min-width:0}
            #${APP.settingsId} .af-general-field>span{color:#75532b;font-weight:bold;font-size:10px;text-transform:uppercase}
            #${APP.settingsId} .af-general-input{display:flex;align-items:center;justify-content:flex-end;gap:4px;min-width:0}
            #${APP.settingsId} .af-general-input input{width:64px;flex:0 0 64px}
            #${APP.settingsId} .af-general-input small{color:#8a6c3e;font-size:8px;white-space:nowrap}
            #${APP.settingsId} select[data-setting]{width:100%;height:25px;padding:2px 5px;border:1px solid #d2b275;border-radius:3px;background:#fffaf0;color:#3b2814;font:11px Verdana,Arial,sans-serif}
            #${APP.settingsId} .af-group-wrap{margin-top:8px;padding-top:7px;border-top:1px solid #c6a767}
            #${APP.settingsId} .af-group-grid{display:grid;grid-template-columns:minmax(300px,520px) minmax(220px,1fr);align-items:center;gap:8px}
            #${APP.settingsId} .af-group-field{grid-template-columns:135px minmax(160px,1fr)}
            #${APP.settingsId} .af-group-status{min-height:34px;padding:6px 8px;border:1px dashed #d1b475;border-radius:3px;background:#fff4d6;color:#80643b;font-size:9px;line-height:19px}
            #${APP.settingsId} .af-spy-wrap{margin-top:8px;padding-top:7px;border-top:1px solid #c6a767}
            #${APP.settingsId} :is(.af-spy-card,.af-wall-breaker-card){border:1px solid #c4a15d;border-radius:4px;background:#faefd0;box-shadow:0 1px 2px #70502024;overflow:hidden;transition:opacity .15s ease}
            #${APP.settingsId} .af-spy-off,#${APP.settingsId} .af-wall-breaker-off{opacity:.58}
            #${APP.settingsId} .af-spy-head{display:flex;align-items:center;gap:7px;min-height:32px;padding:4px 8px;border-bottom:1px solid #d3b778;background:#f8e8bc}
            #${APP.settingsId} .af-spy-badge{display:inline-flex;align-items:center;justify-content:center;width:24px;height:22px;border:1px solid #594325;border-radius:4px;background:linear-gradient(#55758a,#263d4b);box-shadow:inset 0 1px #ffffff73,0 1px 2px #0005;color:#fff4d2;font-size:14px}
            #${APP.settingsId} .af-spy-badge img{display:block;width:18px;height:18px;object-fit:contain}
            #${APP.settingsId} .af-spy-name{font-weight:bold;font-size:12px;flex:1}
            #${APP.settingsId} .af-spy-status{margin-right:8px;color:#80643b;font-size:9px;white-space:nowrap}
            #${APP.settingsId} .af-spy-body{padding:7px 8px}
            #${APP.settingsId} .af-spy-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:6px}
            #${APP.settingsId} .af-spy-field{min-height:42px;padding:4px 6px;border:1px solid #d1b475;border-radius:3px;background:#fff4d6;display:grid;grid-template-columns:minmax(80px,1fr) 64px;align-items:center;gap:6px}
            #${APP.settingsId} .af-spy-field>span{color:#75532b;font-weight:bold;font-size:9px;text-transform:uppercase;line-height:13px}
            #${APP.settingsId} .af-spy-field input{width:64px}
            #${APP.settingsId} .af-spy-help{display:block;margin-top:6px;color:#87683d;font-size:9px;line-height:13px}
            #${APP.settingsId} .af-spy-off .af-spy-body{pointer-events:none}
            #${APP.settingsId} .af-wall-breaker-card .af-spy-head{flex-wrap:wrap}
            #${APP.settingsId} .af-wall-breaker-card .af-spy-status{white-space:normal}
            #${APP.settingsId} .af-wall-breaker-card .af-spy-field:has(select){grid-template-columns:minmax(0,1fr)}
            @media(max-width:800px){#${APP.settingsId} .af-general-grid{grid-template-columns:minmax(0,1fr);max-width:none}}
            @media(max-width:800px){#${APP.settingsId} .af-group-grid{grid-template-columns:1fr}}
            @media(max-width:950px){#${APP.settingsId} .af-model-grid{grid-template-columns:1fr}#${APP.settingsId} .af-settings-title{font-size:17px}}
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    function createWorkerPanel() {
        let panel = document.getElementById(APP.statusId);
        if (!panel) {
            panel = document.createElement('div');
            panel.id = APP.statusId;
            panel.innerHTML = `
                <strong>${escapeHtml(APP.name)} v${APP.version}</strong>
                <span data-role="state"></span>
            `;
        }
        state.panel = panel;
    }

    function createModelsPanel() {
        let panel = document.getElementById(APP.settingsId);
        if (!panel) {
            panel = document.createElement('section');
            panel.id = APP.settingsId;
            panel.setAttribute('aria-label', 'Definições dos modelos do AutoFarm');
            panel.innerHTML = `
                <header class="af-settings-title">
                    <span>Auto Farm — Definições <small>v${APP.version}</small></span>
                    <span class="af-settings-actions">
                        <small data-role="saved">Guardado automaticamente</small>
                        <button class="af-settings-disclosure" type="button" data-role="settings-disclosure" aria-controls="${APP.settingsId}-content" aria-expanded="true">Recolher</button>
                        <span class="af-settings-timer" data-role="settings-timer">A iniciar…</span>
                        <button id="${APP.settingsToggleId}" class="af-settings-toggle" type="button">Ligar</button>
                    </span>
                </header>
                <div class="af-models-wrap" id="${APP.settingsId}-content" data-role="settings-content">
                    <div class="af-mode-settings">
                        <label>
                            Modo de farm
                            <select data-setting="farm.mode">
                                <option value="assistant">Assistente de Saque</option>
                                <option value="rally">Praça de Reuniões</option>
                            </select>
                        </label>
                        <label title="Limite de todos os envios, medido a partir da aldeia de origem. Aplica-se também ao cerco e à espionagem.">
                            Raio global (campos)
                            <input type="number" min="1" max="999" step="1" data-setting="farm.radius">
                        </label>
                        <small data-role="farm-mode-status"></small>
                    </div>
                    <div class="af-section-title">MODELOS</div>
                    <div class="af-model-grid">
                        ${modelCard('a', 'A')}
                        ${modelCard('b', 'B')}
                        ${modelCard('c', 'C')}
                    </div>
                    <div class="af-general-wrap">
                        <div class="af-section-title">TEMPOS E RONDAS</div>
                        <div class="af-general-grid">
                            <label class="af-general-field">
                                <span>Entre ataques</span>
                                <span class="af-general-input">
                                    <input type="number" min="223" max="60000" step="1" data-setting="general.attackIntervalMs" aria-label="Intervalo entre ataques em milissegundos" title="Mínimo técnico: 223 ms. Recomendado: 250 ms ou mais.">
                                    <small>ms · ±10% · mín. 223 · ≤5/s</small>
                                </span>
                            </label>
                            <label class="af-general-field">
                                <span>Entre rondas</span>
                                <span class="af-general-input">
                                    <input type="number" min="1" max="86400" step="1" data-setting="general.roundPauseSeconds" aria-label="Pausa entre rondas em segundos">
                                    <small>seg. · ±10%</small>
                                </span>
                            </label>
                        </div>
                    </div>
                    <div class="af-group-wrap">
                        <div class="af-section-title">ALDEIAS DA RONDA</div>
                        <div class="af-group-grid">
                            <label class="af-general-field af-group-field">
                                <span>Grupo que farma</span>
                                <select data-setting="farm.groupId" aria-label="Grupo de aldeias que participa nas rondas">
                                    <option value="0">Todas as aldeias</option>
                                </select>
                            </label>
                            <div class="af-group-status" data-role="group-status">A carregar os grupos e aldeias do jogo…</div>
                        </div>
                    </div>
                    <div class="af-spy-wrap">
                        <div class="af-section-title">ESPIAR ALDEIAS BB</div>
                        <article class="af-spy-card">
                            <header class="af-spy-head">
                                <span class="af-spy-badge" aria-hidden="true"><img src="/graphic/unit/unit_spy.png" alt=""></span>
                                <span class="af-spy-name">Modelo Espião BB</span>
                                <span class="af-spy-status" data-role="spy-status">Inativo</span>
                                <span class="af-model-counters">
                                    <span class="af-model-count" data-spy-active-count>
                                        <span class="af-model-count-label">Ataques em Curso</span>
                                        <strong class="af-model-count-value" data-spy-active-value>0/25</strong>
                                    </span>
                                    <span class="af-model-count" data-spy-round-count>
                                        <span class="af-model-count-label">Enviados na Ronda</span>
                                        <strong class="af-model-count-value" data-spy-round-value>0/25</strong>
                                    </span>
                                </span>
                                <label class="af-switch">
                                    <input class="af-spy-enabled" type="checkbox" data-setting="spy.enabled">
                                    <span class="af-switch-track" aria-hidden="true"></span>
                                    <span>Ativo</span>
                                </label>
                            </header>
                            <div class="af-spy-body">
                                <div class="af-spy-grid">
                                    <label class="af-spy-field">
                                        <span>Batedores/alvo</span>
                                        <input type="number" min="1" max="100" step="1" data-setting="spy.scoutsPerVillage">
                                    </label>
                                    <label class="af-spy-field">
                                        <span>Cavalaria ligeira/alvo</span>
                                        <input type="number" min="0" max="1000000" step="1" data-setting="spy.lightPerVillage" title="0 envia apenas batedores">
                                    </label>
                                    <label class="af-spy-field">
                                        <span>Raio máximo (campos)</span>
                                        <input type="number" min="1" max="200" step="1" data-setting="spy.radius">
                                    </label>
                                    <label class="af-spy-field">
                                        <span>Máx. de ataques</span>
                                        <input type="number" min="1" max="500" step="1" data-setting="spy.maxAttacks" title="Máximo de espionagens simultaneamente em curso">
                                    </label>
                                    <label class="af-spy-field">
                                        <span>Entre espionagens (ms) ±10%</span>
                                        <input type="number" min="223" max="60000" step="1" data-setting="spy.intervalMs" title="Mínimo técnico: 223 ms. Recomendado: 250 ms ou mais. Variação automática de ±10%.">
                                    </label>
                                </div>
                                <small class="af-spy-help">Envia batedores e, se configurada, cavalaria ligeira no mesmo ataque. O máximo limita as espionagens em curso. Seleciona aldeias bárbaras por distância e ignora as que este modelo já espiou.</small>
                            </div>
                        </article>
                    </div>
                    <div class="af-spy-wrap">
                        <article class="af-wall-breaker-card" aria-label="Partir Muralhas">
                            <header class="af-spy-head">
                                <span class="af-spy-badge" aria-hidden="true"><img src="/graphic/buildings/wall.png" alt=""></span>
                                <span class="af-spy-name">Partir Muralhas</span>
                                <span class="af-spy-status" data-role="wall-breaker-status" aria-live="polite">Inativo</span>
                                <label class="af-switch">
                                    <input type="checkbox" data-setting="wallBreaker.enabled" aria-label="Ativar Partir Muralhas">
                                    <span class="af-switch-track" aria-hidden="true"></span>
                                    <span>Ativo</span>
                                </label>
                            </header>
                            <div class="af-spy-body">
                                <div class="af-spy-grid">
                                    <label class="af-spy-field">
                                        <span>Perfil de ataque</span>
                                        <select data-setting="wallBreaker.profile">
                                            <option value="offensive">Ofensivo com vikings</option>
                                            <option value="defensive">Defensivo com espadachins e lanceiros</option>
                                        </select>
                                    </label>
                                    <label class="af-spy-field">
                                        <span>Armas de cerco</span>
                                        <select data-setting="wallBreaker.siege">
                                            <option value="ram">Aríetes</option>
                                            <option value="catapult">Catapultas</option>
                                            <option value="both">Aríetes e catapultas</option>
                                        </select>
                                    </label>
                                    <label class="af-spy-field">
                                        <span>Raio máximo (campos)</span>
                                        <input type="number" min="1" max="200" step="1" data-setting="wallBreaker.radius">
                                    </label>
                                </div>
                                <small class="af-spy-help">Envia um batedor após um relatório amarelo. Cada ataque de cerco usa 100 de população e pelo menos 5 unidades de cada arma escolhida. O perfil defensivo dá preferência a espadachins.</small>
                            </div>
                        </article>
                    </div>
                </div>
            `;

            panel.addEventListener('change', event => {
                if (
                    !(event.target instanceof HTMLInputElement) &&
                    !(event.target instanceof HTMLSelectElement)
                ) return;
                if (!event.target.dataset.setting) return;
                saveSettingsFromPanel();
            });
            panel.querySelector(`#${APP.settingsToggleId}`)?.addEventListener('click', event => {
                event.preventDefault();
                if (isEnabled()) disable();
                else enable(false);
            });
            panel.querySelector('[data-role="settings-disclosure"]')?.addEventListener('click', event => {
                const collapsed = event.currentTarget.getAttribute('aria-expanded') === 'true';
                renderSettingsDisclosure(collapsed);
                try {
                    localStorage.setItem(keys.settingsCollapsed, collapsed ? '1' : '0');
                } catch (_) {
                    // O painel continua a poder ser recolhido sem guardar a preferência.
                }
            });
        }

        state.settingsPanel = panel;
        try {
            renderSettingsDisclosure(localStorage.getItem(keys.settingsCollapsed) === '1');
        } catch (_) {
            // Por omissão, as definições aparecem expandidas.
        }
        // O content_value pode ser uma célula: os painéis ficam dentro dela, acima do jogo.
        const content = document.getElementById('content_value') ||
            document.getElementById('contentContainer') || document.body;
        content.prepend(state.panel, panel);

        renderSettingsUi();
        if (state.captchaPaused) {
            setSpyStatus('Verificação — em pausa');
            renderCaptchaGroupStatus();
        } else {
            loadGroupsIntoPanel();
        }
    }

    function renderSettingsDisclosure(collapsed) {
        const panel = state.settingsPanel;
        const button = panel?.querySelector('[data-role="settings-disclosure"]');
        const content = panel?.querySelector('[data-role="settings-content"]');
        if (!button || !content) return;

        if (collapsed && content.contains(document.activeElement)) button.focus();
        content.hidden = collapsed;
        const saved = panel.querySelector('[data-role="saved"]');
        if (saved) saved.hidden = collapsed;
        button.textContent = collapsed ? 'Expandir' : 'Recolher';
        button.setAttribute('aria-expanded', String(!collapsed));
    }

    function modelCard(modelKey, letter) {
        const base = `models.${modelKey}`;
        const reportOptions = [
            ['blue', 'Azul', 'af-blue'],
            ['green', 'Verde', 'af-green'],
            ['yellow', 'Amarelo', 'af-yellow'],
            ['red', 'Vermelho', 'af-red'],
            ['redBlue', 'Verm./azul', 'af-red-blue'],
            ['redYellow', 'Verm./amar.', 'af-red-yellow'],
        ];

        return `
            <article class="af-model-card" data-model="${modelKey}">
                <header class="af-model-head">
                    <span class="af-model-badge" aria-hidden="true">${letter}</span>
                    <span class="af-model-name">Modelo ${letter}</span>
                    <span class="af-model-counters">
                        <span class="af-model-count" data-model-active-count="${modelKey}">
                            <span class="af-model-count-label">Ataques em Curso</span>
                            <strong class="af-model-count-value" data-model-active-value="${modelKey}">0/∞</strong>
                        </span>
                        <span class="af-model-count" data-model-round-count="${modelKey}">
                            <span class="af-model-count-label">Enviados na Ronda</span>
                            <strong class="af-model-count-value" data-model-round-value="${modelKey}">0/∞</strong>
                        </span>
                    </span>
                    <label class="af-switch">
                        <input class="af-model-enabled" type="checkbox" data-setting="${base}.enabled">
                        <span class="af-switch-track" aria-hidden="true"></span>
                        <span>Ativo</span>
                    </label>
                </header>
                <div class="af-model-body">
                    <div data-direct-only>
                        <div class="af-subtitle">Tropas por ataque</div>
                        <div class="af-unit-grid">
                            ${Object.entries(FARM_UNITS).map(([unit, label]) => `
                                <label title="${label}">
                                    <img src="/graphic/unit/unit_${unit}.png" alt="">
                                    <input type="number" min="0" max="1000000" step="1" data-setting="${base}.units.${unit}" aria-label="${label} no Modelo ${letter}">
                                </label>
                            `).join('')}
                        </div>
                    </div>
                    <div class="af-filter-row" data-filter="wall">
                        <span class="af-filter-label"><img src="/graphic/buildings/wall.png" alt="">Muralha máx.</span>
                        <input type="checkbox" data-setting="${base}.wall.enabled" aria-label="Limitar muralha do Modelo ${letter}">
                        <input type="number" min="0" max="20" step="1" data-setting="${base}.wall.max" aria-label="Nível máximo de muralha do Modelo ${letter}">
                    </div>
                    <div class="af-filter-row" data-filter="distance">
                        <span class="af-filter-label"><span aria-hidden="true">⚑</span>Distância máx.</span>
                        <input type="checkbox" data-setting="${base}.distance.enabled" aria-label="Limitar distância do Modelo ${letter}">
                        <input type="number" min="0" max="999" step="1" data-setting="${base}.distance.max" aria-label="Distância máxima do Modelo ${letter}">
                    </div>
                    <div class="af-filter-row" data-filter="maxAttacks">
                        <span class="af-filter-label" title="Limita os comandos simultaneamente em curso"><span aria-hidden="true">⚔</span>Máx. de ataques</span>
                        <input type="checkbox" data-setting="${base}.maxAttacks.enabled" aria-label="Limitar ataques simultaneamente em curso do Modelo ${letter}">
                        <input type="number" min="1" max="10000" step="1" data-setting="${base}.maxAttacks.max" aria-label="Máximo de ataques simultaneamente em curso do Modelo ${letter}">
                    </div>
                    <div class="af-filter-row" data-filter="sameVillage">
                        <span class="af-filter-label" title="Conta os ataques de ida e de regresso. Quando um alvo está no limite, a ronda continua até um campo além desse alvo. Envia no máximo um ataque por alvo em cada ronda."><span aria-hidden="true">↻</span>Ataques/alvo</span>
                        <input type="checkbox" data-setting="${base}.sameVillage.enabled" aria-label="Limitar ataques de ida e de regresso para a mesma aldeia no Modelo ${letter}">
                        <input type="number" min="1" max="50" step="1" data-setting="${base}.sameVillage.max" aria-label="Máximo de ataques de ida e de regresso para a mesma aldeia no Modelo ${letter}">
                    </div>
                    <div class="af-subtitle">Tipo de saque</div>
                    <div class="af-loot-types">
                        <label class="af-check-option">
                            <input type="checkbox" data-setting="${base}.loot.full">
                            <span aria-hidden="true">💰</span>Saque total
                        </label>
                        <label class="af-check-option">
                            <input type="checkbox" data-setting="${base}.loot.partial">
                            <span aria-hidden="true">🪙</span>Saque parcial
                        </label>
                    </div>

                    <div class="af-subtitle">Relatórios</div>
                    <div class="af-reports">
                        ${reportOptions.map(([key, label, dotClass]) => `
                            <label class="af-report-option" data-report="${key}">
                                <input type="checkbox" data-setting="${base}.reports.${key}">
                                <span class="af-report-dot ${dotClass}" aria-hidden="true"></span>
                                <span>${label}</span>
                            </label>
                        `).join('')}
                    </div>
                    <small class="af-report-help">As cores selecionadas permitem o envio.</small>
                    <small class="af-report-help">Relatórios azuis ou verm./azul sem saque seguem o filtro de cor.</small>
                </div>
            </article>
        `;
    }

    function saveSettingsFromPanel() {
        if (!state.settingsPanel) return;
        const spyWasEnabled = Boolean(state.settings?.spy?.enabled);
        const previousGroupId = String(state.settings?.farm?.groupId || '0');
        const next = clone(state.settings || DEFAULT_SETTINGS);

        state.settingsPanel.querySelectorAll('input[data-setting],select[data-setting]').forEach(control => {
            const value = control.type === 'checkbox'
                ? control.checked
                : control.type === 'number'
                    ? Number(control.value)
                    : String(control.value);
            setByPath(next, control.dataset.setting, value);
        });

        state.settings = normalizeSettings(next);
        try {
            localStorage.setItem(keys.settings, JSON.stringify(state.settings));
        } catch (error) {
            console.error(`[${APP.shortName}] Não foi possível guardar as definições.`, error);
            notify('error', 'Não foi possível guardar as definições do AutoFarm.');
            return;
        }

        renderSettingsUi();
        showSavedState();
        window.dispatchEvent(new CustomEvent('twPtAutoFarm:settings', {
            detail: { world, settings: clone(state.settings) },
        }));
        if (previousGroupId !== state.settings.farm.groupId) {
            state.farmGeneration += 1;
            clearFarmTimer();
            clearRoundTimer();
            state.farmRunning = false;
            resetRunState();
            loadGroupsIntoPanel();
        }
        if (state.ownsWorker && spyWasEnabled && !state.settings.spy.enabled) {
            const run = ensureRunState();
            if (run.round.phase === 'spying') {
                cancelSpyWork();
                if (run.round.farmCompleted) {
                    completeCurrentVillage(run);
                } else {
                    run.round.phase = 'farming';
                    writeRunState(run);
                    scheduleFarmStep(100);
                }
                return;
            }
        }
        if (state.ownsWorker) resumeRoundWorkflow();
    }

    function renderSettingsUi() {
        if (!state.settingsPanel || !state.settings) return;

        state.settingsPanel.querySelectorAll('input[data-setting],select[data-setting]').forEach(control => {
            const value = getByPath(state.settings, control.dataset.setting);
            if (control.type === 'checkbox') control.checked = Boolean(value);
            else control.value = String(value);
        });

        state.settingsPanel.querySelectorAll('[data-direct-only]').forEach(container => {
            container.hidden = state.settings.farm.mode === 'assistant';
        });
        renderFarmModeStatus();
        state.settingsPanel.querySelectorAll('.af-model-card').forEach(card => {
            const modelKey = card.dataset.model;
            const model = state.settings.models[modelKey];
            const active = Boolean(model.enabled);
            card.classList.toggle('af-model-off', !active);

            card.querySelectorAll('input').forEach(input => {
                input.disabled = !active && !input.classList.contains('af-model-enabled');
            });

            card.querySelectorAll('.af-filter-row').forEach(row => {
                const filter = model[row.dataset.filter];
                row.querySelectorAll('input[type="number"]').forEach(input => {
                    input.disabled = !active || !filter.enabled;
                });
            });

            card.querySelectorAll('.af-report-option').forEach(option => {
                const checkbox = option.querySelector('input[type="checkbox"]');
                option.classList.toggle('af-selected', Boolean(checkbox?.checked));
            });
        });

        const spyCard = state.settingsPanel.querySelector('.af-spy-card');
        if (spyCard) {
            const active = Boolean(state.settings.spy.enabled);
            spyCard.classList.toggle('af-spy-off', !active);
            spyCard.querySelectorAll('input').forEach(input => {
                input.disabled = !active && !input.classList.contains('af-spy-enabled');
            });
            if (!state.spyRunning) setSpyStatus(active ? 'Pronto' : 'Inativo');
        }
        const wallBreakerCard = state.settingsPanel.querySelector('.af-wall-breaker-card');
        if (wallBreakerCard) {
            const active = state.settings.wallBreaker.enabled;
            wallBreakerCard.classList.toggle('af-wall-breaker-off', !active);
            wallBreakerCard.querySelectorAll('select,input[type="number"]').forEach(control => {
                control.disabled = !active;
            });
            renderWallBreakerStatus(readRunState()?.round);
        }
        renderModelCounts();
    }

    function renderFarmModeStatus(round = readRunState()?.round) {
        const status = state.settingsPanel?.querySelector('[data-role="farm-mode-status"]');
        if (!status || !state.settings) return;
        const mode = state.settings.farm.mode;
        if (isEnabled() && round && !['start', 'waiting'].includes(round.phase) && round.mode !== mode) {
            status.textContent = `Ronda em ${FARM_MODES[round.mode]} · próxima ronda em ${FARM_MODES[mode]}.`;
        } else {
            const help = {
                assistant: 'Usa os modelos do jogo. Para bárbaras sem relatório, envia A/B pela Praça de Reuniões.',
                rally: 'Percorre as bárbaras do mapa da mais próxima para a mais distante, mesmo quando algumas ainda não têm relatório.',
            };
            status.textContent = help[mode];
        }
    }

    function setSpyStatus(message) {
        const label = state.settingsPanel?.querySelector('[data-role="spy-status"]');
        if (label) label.textContent = String(message || '');
    }

    async function loadGroupsIntoPanel() {
        const select = state.settingsPanel?.querySelector('select[data-setting="farm.groupId"]');
        const status = state.settingsPanel?.querySelector('[data-role="group-status"]');
        if (!select || !status) return;
        if (state.captchaPaused) {
            select.disabled = true;
            status.textContent = 'Verificação do jogo — automação totalmente em pausa.';
            return;
        }
        const generation = ++state.groupsLoadGeneration;
        const selectedId = String(state.settings?.farm?.groupId || '0');
        select.disabled = true;
        status.textContent = 'A carregar os grupos e aldeias do jogo…';

        try {
            const data = await fetchGroupData(selectedId);
            if (generation !== state.groupsLoadGeneration) return;
            select.textContent = '';
            data.groups.forEach(group => {
                const option = document.createElement('option');
                option.value = group.id;
                option.textContent = group.name;
                select.appendChild(option);
            });
            if (!data.groups.some(group => group.id === selectedId)) {
                const option = document.createElement('option');
                option.value = selectedId;
                option.textContent = `Grupo #${selectedId} (indisponível)`;
                select.appendChild(option);
            }
            select.value = selectedId;
            status.textContent = `${data.name}: ${data.villages.length} aldeia(s). ` +
                'A ronda percorre todas as páginas de cada aldeia antes de avançar.';
        } catch (error) {
            if (generation !== state.groupsLoadGeneration) return;
            if (state.captchaPaused) {
                renderCaptchaGroupStatus();
                return;
            }
            ensureSavedGroupOption(select, selectedId);
            select.value = selectedId;
            status.textContent = `Não foi possível atualizar os grupos: ${getAutomationErrorMessage(error).slice(0, 120)}`;
            console.warn(`[${APP.shortName}] Não foi possível carregar os grupos.`, error);
        } finally {
            if (generation === state.groupsLoadGeneration) select.disabled = false;
        }
    }

    function ensureSavedGroupOption(select, groupId) {
        if (!Array.from(select.options).some(option => option.value === '0')) {
            select.add(new Option('Todas as aldeias', '0'));
        }
        if (!Array.from(select.options).some(option => option.value === groupId)) {
            select.add(new Option(`Grupo guardado #${groupId}`, groupId));
        }
    }

    async function fetchGroupData(groupId) {
        const modes = ['units', 'combined', 'prod'];
        const groups = [];
        const seenGroups = new Set();
        let lastError = null;
        let received = false;

        for (const mode of modes) {
            try {
                const page = await requestBackgroundPage(buildGroupOverviewUrl(groupId, mode), 30000);
                const documentValue = new DOMParser().parseFromString(page.text, 'text/html');
                if (hasCaptchaChallenge(documentValue)) {
                    throw new Error('O jogo pediu uma verificação antes de listar os grupos.');
                }
                received = true;
                extractGameGroups(documentValue).forEach(group => {
                    if (!seenGroups.has(group.id)) {
                        seenGroups.add(group.id);
                        groups.push(group);
                    }
                });
                const villages = extractGroupVillages(documentValue);
                if (villages.length) {
                    const selected = groups.find(group => group.id === String(groupId));
                    return {
                        groups: ensureAllVillagesGroup(groups),
                        villages,
                        name: selected?.name || (String(groupId) === '0' ? 'Todas as aldeias' : `Grupo #${groupId}`),
                    };
                }
            } catch (error) {
                lastError = error;
                if (/verificação/i.test(getAutomationErrorMessage(error))) throw error;
            }
        }

        const normalizedGroups = ensureAllVillagesGroup(groups);
        const selected = normalizedGroups.find(group => group.id === String(groupId));
        if (String(groupId) === '0') {
            const currentId = getVillageId();
            const villageCount = Number(window.game_data?.player?.villages);
            if (villageCount === 1 && /^\d+$/.test(currentId)) {
                return { groups: normalizedGroups, villages: [currentId], name: selected?.name || 'Todas as aldeias' };
            }
            const playerId = String(window.game_data?.player?.id || '');
            if (/^[1-9]\d*$/.test(playerId) && automationCanRun()) {
                try {
                    const villages = (await fetchMapVillages(playerId)).map(village => String(village.id));
                    if (villages.includes(currentId) && (!villageCount || villages.length === villageCount)) {
                        return { groups: normalizedGroups, villages, name: selected?.name || 'Todas as aldeias' };
                    }
                } catch (error) {
                    if (state.captchaPaused) throw error;
                    lastError = error;
                }
            }
        }
        if (!received && lastError) throw lastError;
        if (String(groupId) !== '0' && !selected) {
            throw new Error('O grupo escolhido já não existe ou não pôde ser lido.');
        }
        return {
            groups: normalizedGroups,
            villages: [],
            name: selected?.name || 'Todas as aldeias',
        };
    }

    function buildGroupOverviewUrl(groupId, mode) {
        const url = new URL(buildFarmUrl(getVillageId(), 'rally'));
        url.searchParams.set('screen', 'overview_villages');
        url.searchParams.set('mode', mode);
        if (mode === 'units') {
            url.searchParams.set('type', 'complete');
            url.searchParams.set('units_type', 'complete');
        } else {
            url.searchParams.delete('type');
            url.searchParams.delete('units_type');
        }
        url.searchParams.set('group', String(groupId));
        url.searchParams.set('page', '-1');
        ['action', 'ajax', 'h', workerUrlParameter].forEach(key => url.searchParams.delete(key));
        url.hash = '';
        return url.href;
    }

    function extractGameGroups(documentValue) {
        const groups = [];
        const seen = new Set();
        documentValue.querySelectorAll([
            '#group_selection option',
            'select[name="group"] option',
            'select[id*="group"] option',
        ].join(',')).forEach(option => {
            const id = String(option.value || '').trim();
            if (!/^-?\d+$/.test(id) || seen.has(id)) return;
            seen.add(id);
            groups.push({ id, name: option.textContent.trim() || `Grupo #${id}` });
        });
        return ensureAllVillagesGroup(groups);
    }

    function ensureAllVillagesGroup(groupsValue) {
        const groups = Array.isArray(groupsValue) ? groupsValue.slice() : [];
        if (!groups.some(group => group.id === '0')) {
            groups.unshift({ id: '0', name: 'Todas as aldeias' });
        }
        return groups;
    }

    function extractGroupVillages(documentValue) {
        const villages = [];
        const seen = new Set();
        const rows = documentValue.querySelectorAll([
            '#units_table tr',
            '#combined_table tr',
            '#production_table tr',
            '#buildings_table tr',
            'table.overview_table tr',
            'table.vis tr',
        ].join(','));
        rows.forEach(row => {
            if (!/\d{1,3}\s*[|]\s*\d{1,3}/.test(row.textContent || '')) return;
            let id = '';
            const link = row.querySelector('a[href*="village="]');
            if (link) {
                try {
                    id = new URL(link.href, window.location.href).searchParams.get('village') || '';
                } catch (_) {
                    id = '';
                }
            }
            if (!/^\d+$/.test(id)) {
                const marked = row.matches('[data-village-id],[data-id]')
                    ? row
                    : row.querySelector('[data-village-id],[data-id]');
                id = String(marked?.getAttribute('data-village-id') || marked?.getAttribute('data-id') || '');
            }
            if (/^\d+$/.test(id) && Number(id) > 0 && !seen.has(id)) {
                seen.add(id);
                villages.push(id);
            }
        });
        return villages;
    }

    function showSavedState() {
        const label = state.settingsPanel?.querySelector('[data-role="saved"]');
        if (!label) return;
        window.clearTimeout(state.savedTimer);
        label.textContent = '✓ Guardado agora';
        state.savedTimer = window.setTimeout(() => {
            label.textContent = 'Guardado automaticamente';
        }, 1600);
    }

    function startCaptchaProtection() {
        state.captchaObserver?.disconnect();
        state.captchaObserver = new MutationObserver(() => {
            window.clearTimeout(state.captchaCheckTimer);
            state.captchaCheckTimer = window.setTimeout(() => {
                state.captchaCheckTimer = 0;
                monitorCaptchaProtection();
            }, APP.captchaObserveDebounceMs);
        });
        if (document.documentElement) {
            state.captchaObserver.observe(document.documentElement, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['id', 'class', 'src', 'data-sitekey', 'data-bot-protect'],
            });
        }
        monitorCaptchaProtection();
    }

    function monitorCaptchaProtection() {
        if (state.destroyed) return true;
        if (hasCaptchaChallenge(document)) {
            pauseForCaptcha('página do jogo');
            return true;
        }
        if (state.captchaPaused) {
            scheduleCaptchaResumeCheck();
            return true;
        }
        return false;
    }

    function hasCaptchaChallenge(documentValue) {
        if (!documentValue?.documentElement) return false;
        if (documentValue.body?.hasAttribute('data-bot-protect')) return true;
        if (documentValue.querySelector([
            '#bot_check',
            '#botprotection_quest',
            '#captcha',
            '#captcha_form',
            '[id^="captcha" i]',
            '[id*="recaptcha" i]',
            '[id*="hcaptcha" i]',
            '.captcha',
            '.captcha-container',
            '.g-recaptcha',
            '.h-captcha',
            '[data-sitekey]',
            '[data-hcaptcha-widget-id]',
            'iframe[src*="recaptcha" i]',
            'iframe[src*="hcaptcha" i]',
            'iframe[src*="turnstile" i]',
            'textarea[name="g-recaptcha-response"]',
            'textarea[name="h-captcha-response"]',
            'input[name*="captcha" i]',
            'form[action*="captcha" i]',
        ].join(','))) return true;

        const text = getCaptchaReadableText(documentValue);
        if (/(?:protecao contra bots|verificacao (?:da |de )?protecao (?:de |do )?bot|antes de poderes continuar a jogar|bot protection (?:check|verification)|verify (?:that )?you are human)/i.test(text)) {
            return true;
        }
        return Array.from(documentValue.querySelectorAll([
            '#error',
            '.error_box',
            '.error-message',
            '.error-msg',
            '.ui-state-error',
            '#notifications .error',
            '.notification.error',
        ].join(','))).some(element => isCaptchaMessage(element.textContent));
    }

    function getCaptchaReadableText(documentValue) {
        const body = documentValue?.body;
        if (!body) return '';
        if (documentValue === document && typeof body.innerText === 'string') {
            const copy = body.cloneNode(true);
            removeAutomationUiFromClone(copy);
            return normalizeText(copy.innerText || copy.textContent || '');
        }
        const copy = body.cloneNode(true);
        removeAutomationUiFromClone(copy);
        copy.querySelectorAll('script,style,noscript,template,svg').forEach(element => element.remove());
        return normalizeText(copy.textContent || '');
    }

    function removeAutomationUiFromClone(root) {
        if (!root?.querySelectorAll) return;

        root.querySelectorAll([
            '#tp-theplaguept-script-bar',
            '#tw-discord-alerts-ui',
            '#tw-discord-alerts-panel',
            '#popup_box_twDiscordAlertsSettings',
            '#twPtAutoFarm-worker-status',
            '#twPtAutoFarm-settings',
            '#auto-farm-a-settings',
            '#auto-farm-a-toggle',
            '[data-tw-alerts-settings]',
            '[data-tp-title]'
        ].join(',')).forEach(element => element.remove());
    }

    function responseHasCaptcha(html) {
        const source = String(html || '');
        if (!/<(?:!doctype|html|body|form|iframe|div|script)\b/i.test(source)) return false;
        const documentValue = new DOMParser().parseFromString(source, 'text/html');
        if (hasCaptchaChallenge(documentValue)) return true;
        const bodyText = getCaptchaReadableText(documentValue);
        return bodyText.length > 0 && bodyText.length <= 1500 && isCaptchaMessage(bodyText);
    }

    function pauseForCaptcha(source, revealOnPage = false) {
        const wasPaused = state.captchaPaused;
        state.captchaPaused = true;
        try {
            sessionStorage.setItem(keys.captchaPause, '1');
        } catch (_) {
            // A pausa continua válida nesta página mesmo sem armazenamento disponível.
        }
        window.clearTimeout(state.captchaResumeTimer);
        state.captchaResumeTimer = 0;
        if (wasPaused) {
            scheduleCaptchaRevealReload(revealOnPage);
            return true;
        }
        stopFarmLoop();
        setSpyStatus('Verificação — em pausa');
        renderCaptchaGroupStatus();
        updateUi();

        if (!wasPaused) {
            console.warn(`[${APP.shortName}] Automação pausada por verificação do jogo (${source}).`);
            notify('error', 'Verificação do jogo detetada. O AutoFarm foi totalmente pausado; resolve-a manualmente.');
        }

        scheduleCaptchaRevealReload(revealOnPage);
        return true;
    }

    function scheduleCaptchaRevealReload(revealOnPage) {
        if (revealOnPage && !hasCaptchaChallenge(document) && !state.captchaReloadTimer) {
            state.captchaReloadTimer = window.setTimeout(() => {
                state.captchaReloadTimer = 0;
                if (state.captchaPaused && !state.destroyed) window.location.reload();
            }, 250);
        }
    }

    function scheduleCaptchaResumeCheck() {
        if (!state.captchaPaused || state.captchaResumeTimer || state.destroyed) return;
        state.captchaResumeTimer = window.setTimeout(() => {
            state.captchaResumeTimer = 0;
            if (hasCaptchaChallenge(document)) {
                pauseForCaptcha('página do jogo');
                return;
            }

            state.captchaPaused = false;
            try {
                sessionStorage.removeItem(keys.captchaPause);
            } catch (_) {
                // O estado local já foi libertado.
            }
            updateUi();
            notify('success', 'Verificação resolvida. O AutoFarm pode continuar.');

            if (!automationCanRun()) return;
            if (!isManagedWorker()) {
                superviseWorker();
                return;
            }
            if (!state.settingsPanel) {
                window.location.reload();
                return;
            }
            loadGroupsIntoPanel();
            loadWorldUnitSpeed();
            if (state.ownsWorker) resumeRoundWorkflow();
            else startWorker();
        }, APP.captchaResumeMs);
    }

    function renderCaptchaGroupStatus() {
        const status = state.settingsPanel?.querySelector('[data-role="group-status"]');
        const select = state.settingsPanel?.querySelector('select[data-setting="farm.groupId"]');
        if (select) select.disabled = true;
        if (status) status.textContent = 'Verificação do jogo — automação totalmente em pausa.';
    }

    function automationCanRun() {
        return isEnabled() && !state.captchaPaused && !state.destroyed;
    }

    function enable(openTab) {
        const mode = state.settings.farm.mode;
        if (!hasConfiguredFarmWork(mode)) {
            notify('error', missingFarmWorkMessage(mode));
            return;
        }
        const wasEnabled = isEnabled();
        if (!wasEnabled) resetRunState();
        else ensureRunState();
        localStorage.removeItem(keys.workerNotice);
        localStorage.setItem(keys.enabled, '1');
        state.popupBlocked = false;
        state.nextWorkerOpenAttemptAt = 0;

        if (hasCaptchaChallenge(document)) pauseForCaptcha('página do jogo');

        if (!state.captchaPaused) {
            if (isManagedWorker()) startWorker();
            else if (openTab) openWorker(true);
            else superviseWorker();
            notify('success', `${APP.shortName} ligado em ${world}.`);
        }
        updateUi();
    }

    function disable() {
        localStorage.setItem(keys.enabled, '0');
        state.popupBlocked = false;
        clearWorkerOpening(false);
        stopWorker();
        if (!isManagedWorker()) closeControllerWorker();
        closeManagedWorkerWindow(100, false);
        updateUi();
        notify('success', `${APP.shortName} desligado em ${world}.`);
    }

    function stopWithWorkerNotice(message, closeTab = true) {
        localStorage.setItem(keys.workerNotice, JSON.stringify({
            reason: message,
            updatedAt: Date.now(),
        }));
        localStorage.setItem(keys.enabled, '0');
        localStorage.removeItem(keys.worker);
        clearWorkerOpening(false);
        state.popupBlocked = false;
        state.nextWorkerOpenAttemptAt = Number.POSITIVE_INFINITY;
        stopWorker();
        updateUi();
        notify('error', message);
        if (closeTab) closeManagedWorkerWindow(150, false);
    }

    function stopForUnavailableFarmMode(mode) {
        const messages = {
            assistant: 'O Assistente de Saque está indisponível. Podes selecionar Praça de Reuniões nas definições.',
            rally: 'A Praça de Reuniões não está disponível nesta aldeia. O AutoFarm foi desligado.',
        };
        const message = messages[mode];
        stopWithWorkerNotice(message, false);
    }

    function openWorker(fromUserGesture) {
        if (state.destroyed) return null;
        if (state.captchaPaused || hasCaptchaChallenge(document)) {
            pauseForCaptcha('página do jogo');
            return null;
        }

        if (isManagedWorker()) {
            if (isEnabled()) startWorker();
            else if (!isFarmPage()) {
                const url = new URL(buildFarmUrl());
                url.searchParams.set(workerUrlParameter, '1');
                window.location.assign(url.href);
            }
            updateUi();
            return window;
        }

        if (state.workerWindow?.closed) state.workerWindow = null;
        const opening = readWorkerOpening();
        if (isFreshWorkerOpening(opening) || isFreshWorker(readWorker())) {
            updateUi();
            return state.workerWindow;
        }
        const enabled = isEnabled();
        const run = enabled ? ensureRunState() : null;
        if (run?.round.phase === 'waiting') {
            // A ronda concluída libertou o separador. A referência do gestor pode ainda estar desatualizada.
            closeControllerWorker();
            if (!fromUserGesture && run.round.pauseUntil > Date.now()) {
                updateUi();
                return null;
            }
        }
        if (!fromUserGesture && Date.now() < state.nextWorkerOpenAttemptAt) return null;
        // Uma reserva ou um sinal recente protege mudanças de página no mesmo separador.
        closeControllerWorker();

        const controllerHadFocus = typeof document.hasFocus === 'function'
            ? document.hasFocus()
            : !document.hidden;
        const url = new URL(buildFarmUrl());
        url.searchParams.set(workerUrlParameter, '1');
        url.hash = `${workerUrlParameter}=1`;
        if (!claimWorkerOpening(url.href)) {
            updateUi();
            return null;
        }
        if (run?.round.phase === 'waiting') prepareRoundForWorkerOpen(fromUserGesture);
        let worker = null;
        let openedByManager = false;
        if (typeof GM_openInTab === 'function') {
            try {
                worker = GM_openInTab(url.href, {
                    active: false,
                    insert: true,
                    setParent: true,
                });
                openedByManager = Boolean(worker);
            } catch (error) {
                console.warn(
                    `[${APP.shortName}] A abertura em segundo plano não ficou disponível.`,
                    error
                );
            }
        }
        if (!worker) {
            try {
                worker = window.open(url.href, workerWindowName);
            } catch (error) {
                console.error(`[${APP.shortName}] Não foi possível abrir o worker.`, error);
            }
        }

        if (!worker) {
            clearWorkerOpening();
            state.popupBlocked = true;
            state.nextWorkerOpenAttemptAt = Date.now() + workerOpenRetryMs;
            updateUi();
            if (fromUserGesture) {
                notify('error', 'O browser bloqueou o separador da Praça de Reuniões. Autoriza pop-ups para este mundo e clica novamente no botão F.');
            }
            return null;
        }

        state.workerWindow = worker;
        state.nextWorkerOpenAttemptAt = 0;
        state.popupBlocked = false;
        if (openedByManager) {
            try {
                worker.onclose = () => {
                    if (state.workerWindow !== worker) return;
                    state.workerWindow = null;
                    if (isFreshWorkerNavigation(readWorkerOpening())) return;
                    clearWorkerOpening();
                    state.nextWorkerOpenAttemptAt = readRunState()?.round.phase === 'waiting'
                        ? 0
                        : Date.now() + workerOpenRetryMs;
                    superviseWorker();
                };
            } catch (_) {
                // O estado partilhado também permite retomar sem o evento de fecho do gestor.
            }
        } else {
            try {
                worker.blur();
                if (controllerHadFocus) window.focus();
            } catch (_) {
                // Alguns browsers não permitem controlar o foco de outro separador.
            }
        }

        notify('success', `${FARM_MODES[getOperatingFarmMode()]} aberto no separador de trabalho.`);
        updateUi();
        return worker;
    }

    function buildFarmUrl(villageId = getVillageId(), mode = getOperatingFarmMode()) {
        const url = new URL(window.location.href);
        ['mode', 'action', 'page', 'Farm_page', 'farm_page', 'from', 'ajax', 'ajaxaction', 'view', 'target', 'group', 'h', 'try', 'x', 'y'].forEach(name => {
            url.searchParams.delete(name);
        });
        url.searchParams.set('screen', FARM_SCREENS[mode]);
        if (villageId) url.searchParams.set('village', villageId);
        if (mode === 'assistant') url.searchParams.set('group', state.settings?.farm?.groupId || '0');
        url.hash = '';
        return url.toString();
    }

    function prepareRoundForWorkerOpen(forceStart = false) {
        const run = ensureRunState();
        if (
            run.round.phase === 'waiting' &&
            (forceStart || run.round.pauseUntil <= Date.now())
        ) {
            run.round.number += 1;
            run.round.pauseUntil = 0;
            run.round.mode = state.settings.farm.mode;
            resetRoundTargetCapacity(run);
            run.round.phase = 'start_reloading';
            writeRunState(run);
        }
        return run;
    }

    function superviseWorker() {
        if (!isManagedWorker() && automationCanRun()) openWorker(false);
    }

    function closeControllerWorker() {
        const worker = state.workerWindow;
        state.workerWindow = null;
        if (!worker || worker.closed) return;
        try {
            worker.close();
        } catch (_) {
            // O navegador pode já ter eliminado a referência ao separador.
        }
    }

    function closeManagedWorkerWindow(delayMs, preserveCaptcha = true) {
        if (!isManagedWorker() || state.closingWorker) return;
        state.closingWorker = true;
        window.setTimeout(() => {
            if (preserveCaptcha && state.captchaPaused) {
                state.closingWorker = false;
                return;
            }
            stopWorker();
            try {
                if (typeof closeCurrentTab === 'function') closeCurrentTab();
                else window.close();
            } catch (error) {
                console.warn(`[${APP.shortName}] O navegador não permitiu fechar o separador.`, error);
            }
        }, Math.max(0, Number(delayMs) || 0));
    }

    function startWorker() {
        if (
            !isManagedWorker() ||
            !automationCanRun() ||
            state.closingWorker ||
            state.ownsWorker ||
            state.acquiringWorker
        ) return;

        state.acquiringWorker = true;
        state.duplicateWorker = false;
        updateUi();

        if (navigator.locks?.request) {
            navigator.locks.request(workerLockName, { mode: 'exclusive', ifAvailable: true }, async lock => {
                state.acquiringWorker = false;
                if (!lock || !automationCanRun()) {
                    state.duplicateWorker = Boolean(!lock);
                    updateUi();
                    return;
                }

                if (!claimWorker()) return;
                await new Promise(resolve => {
                    state.releaseLock = resolve;
                });
            }).catch(error => {
                state.acquiringWorker = false;
                console.warn(`[${APP.shortName}] Web Lock indisponível; a usar controlo local.`, error);
                startFallbackLease();
            });
            return;
        }

        state.acquiringWorker = false;
        startFallbackLease();
    }

    function claimWorker() {
        if (!automationCanRun() || state.closingWorker) return false;
        const mode = getOperatingFarmMode();
        const run = ensureRunState();
        if (run.round.phase !== 'waiting' && !hasConfiguredFarmWork(mode)) {
            stopWithWorkerNotice(missingFarmWorkMessage(mode), false);
            return false;
        }
        state.ownsWorker = true;
        state.duplicateWorker = false;
        publishHeartbeat();
        window.clearInterval(state.heartbeatTimer);
        state.heartbeatTimer = window.setInterval(publishHeartbeat, APP.workerHeartbeatMs);
        updateUi();
        startFarmLoop();
        if (state.ownsWorker && isFarmPage() && !state.navigatingWorker) syncActiveAttacksWithGame(false);
        return state.ownsWorker;
    }

    function startFallbackLease() {
        const current = readWorker();
        if (isFreshWorker(current) && current.tabId !== tabId) {
            state.duplicateWorker = true;
            updateUi();
            return;
        }

        if (!claimWorker()) return;
        window.clearInterval(state.fallbackLeaseTimer);
        state.fallbackLeaseTimer = window.setInterval(() => {
            const worker = readWorker();
            if (isFreshWorker(worker) && worker.tabId !== tabId) {
                stopWorker(false);
                state.duplicateWorker = true;
                updateUi();
            }
        }, APP.workerHeartbeatMs + 400);
    }

    function publishHeartbeat() {
        if (!state.ownsWorker || !isEnabled() || state.navigatingWorker) return;
        state.lastHeartbeatAt = Date.now();
        const heartbeat = {
            tabId,
            world,
            version: APP.version,
            state: state.captchaPaused ? 'captcha' : 'ready',
            villageId: getVillageId(),
            url: window.location.href,
            updatedAt: state.lastHeartbeatAt,
        };
        localStorage.setItem(keys.worker, JSON.stringify(heartbeat));
        clearWorkerOpening(false);
        updateUi();
    }

    function stopWorker(releaseLock = true) {
        stopFarmLoop();
        window.clearInterval(state.heartbeatTimer);
        window.clearInterval(state.fallbackLeaseTimer);
        state.heartbeatTimer = 0;
        state.fallbackLeaseTimer = 0;

        const current = readWorker();
        if (current?.tabId === tabId) localStorage.removeItem(keys.worker);

        state.ownsWorker = false;
        state.acquiringWorker = false;
        if (!isEnabled()) state.duplicateWorker = false;

        if (releaseLock && state.releaseLock) {
            const release = state.releaseLock;
            state.releaseLock = null;
            release();
        }
        updateUi();
    }

    function startMonitor() {
        window.clearInterval(state.monitorTimer);
        state.monitorTimer = window.setInterval(() => {
            if (monitorCaptchaProtection()) {
                updateUi();
                return;
            }
            if (
                isManagedWorker() &&
                isFarmSettingsPage() &&
                isEnabled() &&
                !state.ownsWorker &&
                !state.acquiringWorker
            ) {
                const worker = readWorker();
                if (!isFreshWorker(worker)) startWorker();
            }
            if (isManagedWorker() && isFarmPage() && isEnabled() && state.ownsWorker && !state.navigatingWorker) {
                syncActiveAttacksWithGame(false);
            }
            if (!isManagedWorker()) superviseWorker();
            updateUi();
        }, APP.monitorMs);
    }

    function startSettingsTimer() {
        window.clearInterval(state.settingsTimerInterval);
        state.settingsTimerInterval = window.setInterval(renderSettingsTimer, 1000);
        renderSettingsTimer();
    }

    function renderSettingsTimer() {
        const display = state.settingsPanel?.querySelector('[data-role="settings-timer"]');
        if (!display) return;

        const now = Date.now();
        const run = readRunState();
        let text = 'Em execução';
        let title = 'AutoFarm em execução';

        if (!isEnabled()) {
            text = 'Desligado';
            title = 'AutoFarm desligado';
        } else if (state.captchaPaused) {
            text = 'CAPTCHA — pausa';
            title = 'AutoFarm pausado até a verificação ser resolvida';
        } else if (run?.round?.phase === 'waiting' && run.round.pauseUntil > now) {
            const remaining = formatShortDuration(run.round.pauseUntil - now);
            text = `Nova ronda ${remaining}`;
            title = `Tempo até ao início da próxima ronda: ${remaining}`;
        } else if (!state.ownsWorker && state.acquiringWorker) {
            text = 'A iniciar…';
            title = 'A preparar o worker deste mundo';
        } else if (!state.ownsWorker) {
            text = 'A aguardar worker';
            title = 'A aguardar o worker deste mundo';
        } else if (state.farmRunning) {
            text = 'A enviar…';
            title = 'A processar o próximo envio';
        } else {
            text = 'Ronda em curso';
            title = 'A percorrer as aldeias da ronda atual';
        }

        display.textContent = text;
        display.title = title;
    }

    function formatShortDuration(milliseconds) {
        const totalSeconds = Math.max(0, Math.ceil((Number(milliseconds) || 0) / 1000));
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = String(totalSeconds % 60).padStart(2, '0');
        return hours > 0
            ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
            : `${minutes}:${seconds}`;
    }

    function updateUi() {
        const enabled = isEnabled();
        const captchaPaused = enabled && state.captchaPaused;
        const visualState = captchaPaused ? 'captcha' : (enabled ? 'on' : 'off');
        const label = captchaPaused ? 'Pausado — verificação/CAPTCHA' : (enabled ? 'Ligado' : 'Desligado');
        const panelState = captchaPaused ? 'captcha' : (enabled ? 'active' : 'off');

        if (state.button) {
            state.button.dataset.state = visualState;
            state.button.classList.toggle('af-ligado', enabled && !captchaPaused);
            state.button.classList.toggle('af-verificacao', captchaPaused);
            state.button.dataset.tpTitle = captchaPaused
                ? `${APP_DISPLAY_TITLE}: ${label}. Clique em F para abrir o separador e resolver manualmente; clique em ⏻ para desligar.`
                : `${APP_DISPLAY_TITLE}: ${label}. Clique em F para abrir ou focar; clique em ⏻ para ligar/desligar.`;
            state.button.setAttribute('aria-label', state.button.dataset.tpTitle);
            state.button.removeAttribute('aria-pressed');
            const power = state.button.querySelector('[data-auto-farm-power]');
            if (power) {
                power.setAttribute('aria-checked', enabled ? 'true' : 'false');
                power.setAttribute('title', enabled ? 'Desligar AutoFarm' : 'Ligar AutoFarm');
            }
        }

        const settingsToggle = document.getElementById(APP.settingsToggleId);
        if (settingsToggle) {
            settingsToggle.textContent = enabled ? 'Desligar' : 'Ligar';
            settingsToggle.classList.toggle('af-ligado', enabled && !captchaPaused);
            settingsToggle.classList.toggle('af-verificacao', captchaPaused);
            settingsToggle.setAttribute('aria-pressed', enabled ? 'true' : 'false');
            settingsToggle.setAttribute('aria-label', enabled ? 'Desligar AutoFarm' : 'Ligar AutoFarm');
        }

        if (state.panel) {
            state.panel.dataset.state = panelState;
            const status = state.panel.querySelector('[data-role="state"]');
            if (status) status.textContent = label;
        }
        const round = readRunState()?.round;
        renderFarmModeStatus(round);
        renderGroupRoundStatus(round);
        renderWallBreakerStatus(round);
        renderSettingsTimer();
        if (enabled && !captchaPaused && round?.phase === 'waiting' && round.pauseUntil > Date.now()) {
            showRoundCountdown(Math.ceil((round.pauseUntil - Date.now()) / 1000));
        } else if (!enabled || round?.phase !== 'waiting') {
            hideRoundCountdown();
        }
        renderModelCounts();
    }

    function renderGroupRoundStatus(round) {
        const label = state.settingsPanel?.querySelector('[data-role="group-status"]');
        if (!label || !round?.villages?.length || !round.groupName) return;
        const current = getVillageId() || round.currentVillageId;
        const index = Math.max(0, round.villages.indexOf(current));
        const reports = round.mode === 'assistant' && isAssistantFarmPage()
            ? ` · página ${Number(assistantFarmPageKey().split(':')[1]) + 1}`
            : '';
        const status = round.farmStatus ? ` · ${round.farmStatus}` : '';
        const summary = `Ronda ${round.number} · ${round.groupName}: aldeia ${index + 1}/${round.villages.length} · ` +
            `concluídas ${round.completedVillages.length}/${round.villages.length}${reports}${status}`;
        label.textContent = /[.!?…]$/.test(summary) ? summary : `${summary}.`;
    }

    function setRallyFarmStatus(run, status) {
        const current = readRunState();
        if (!isSameFarmRound(current, run) || current.round.farmStatus === status) return;
        current.round.farmStatus = status;
        writeRunState(current);
    }

    function renderWallBreakerStatus(round) {
        const label = state.settingsPanel?.querySelector('[data-role="wall-breaker-status"]');
        if (!label) return;
        label.textContent = state.settings?.wallBreaker?.enabled ? round?.wallStatus || 'Pronto' : 'Inativo';
    }

    function startFarmLoop() {
        if (!automationCanRun() || !state.ownsWorker) return;
        resumeRoundWorkflow();
    }

    function stopFarmLoop() {
        state.farmGeneration += 1;
        state.navigatingWorker = false;
        state.spyAbortController?.abort();
        state.spyAbortController = null;
        clearFarmTimer();
        clearRoundTimer();
        state.farmRunning = false;
        state.spyRunning = false;
        state.roundPreparing = false;
        state.villagePreparing = false;
        setSpyStatus(state.settings?.spy?.enabled ? 'Pronto' : 'Inativo');
        hideRoundCountdown();
    }

    function clearFarmTimer() {
        window.clearTimeout(state.farmTimer);
        state.farmTimer = 0;
        state.farmDueAt = 0;
        state.farmTimerToken += 1;
    }

    function clearRoundTimer() {
        window.clearTimeout(state.roundTimer);
        state.roundTimer = 0;
        state.roundDueAt = 0;
        state.roundTimerToken += 1;
    }

    function scheduleFarmStep(delayMs) {
        clearFarmTimer();
        if (!isFarmPage() || !automationCanRun() || !state.ownsWorker || state.farmRunning || state.navigatingWorker) return;
        const delay = Math.max(50, Number(delayMs) || 50);
        const token = state.farmTimerToken;
        state.farmDueAt = Date.now() + delay;
        state.farmTimer = window.setTimeout(() => {
            if (token !== state.farmTimerToken) return;
            state.farmTimer = 0;
            state.farmDueAt = 0;
            runFarmStep();
        }, delay);
    }

    async function runFarmStep() {
        state.farmTimer = 0;
        state.farmDueAt = 0;
        if (!automationCanRun() || !state.ownsWorker || state.farmRunning) return;
        const run = ensureRunState();
        if (run.round.phase === 'breaking_walls') {
            await runWallBreakerPhase(run);
            return;
        }
        if (run.round.phase !== 'farming') {
            resumeRoundWorkflow();
            return;
        }

        const generation = state.farmGeneration;
        const assistant = run.round.mode === 'assistant';
        state.farmRunning = true;
        let finishRequested = false;
        let leaveVillage = false;
        let nextDelay = APP.idlePollMs;
        try {
            if (!hasUsableFarmModel()) {
                if (!assistant) setRallyFarmStatus(run, 'Sem modelos ativos com tropas configuradas.');
                finishRequested = true;
                return;
            }
            if (!assistant && !run.round.farmStatus) {
                setRallyFarmStatus(run, 'A cruzar o mapa com os relatórios recentes…');
            }
            if (assistant && !run.round.farmStatus) {
                setRallyFarmStatus(run, 'A ordenar os alvos do Assistente por distância…');
            }
            const assistantTargets = assistant ? await getAssistantRoundTargets(run, generation) : [];
            if (generation !== state.farmGeneration || !automationCanRun()) return;
            let farmData = null;
            try {
                farmData = await getRoundMapFarmData(run);
            } catch (error) {
                if (!assistantTargets.length || !automationCanRun()) throw error;
                console.warn(`[${APP.shortName}] O envio pelo mapa está indisponível nesta ronda.`, error);
            }
            const farmTargets = assistant ? mergeAssistantMapTargets(assistantTargets, farmData?.fallbackTargets || []) : farmData.farmTargets;
            if (generation !== state.farmGeneration || !automationCanRun()) return;
            if (farmTargets.length && Object.values(state.settings.models).some(config => (
                farmModelIsConfigured(config, run.round.mode) && config.sameVillage.enabled
            ))) {
                try {
                    await loadFarmTargetCommands();
                } catch (error) {
                    state.targetCommands = null;
                    if (!automationCanRun()) throw error;
                    if (!state.targetCommandsErrorShown) notify('error', getAutomationErrorMessage(error));
                    state.targetCommandsErrorShown = true;
                }
            }
            if (generation !== state.farmGeneration || !automationCanRun()) return;
            const selection = assistant ? findNextAssistantTask(farmTargets, run) : selectRallyFarmTask(farmTargets, run);
            const { task } = selection;
            if (assistant && task?.pageUrl) {
                setRallyFarmStatus(run, `A abrir a página do alvo mais próximo (${formatFarmDistance(task.distance)}).`);
                navigateToAssistantTargetPage(task);
                return;
            }
            if (!task) {
                setRallyFarmStatus(run, assistant ? describeAssistantFarmStop(farmData, selection) : describeRallyFarmStop(farmData, selection));
                finishRequested = true;
                return;
            }

            const useAssistant = assistant && !task.target.withoutReport;
            if (!assistant) {
                setRallyFarmStatus(run, describeFarmSend(farmData, selection, 'a preparar ataque'));
            }
            const outcome = useAssistant ? await sendAssistantTask(task, run) : await sendFarmTask(task);
            if (generation !== state.farmGeneration || !automationCanRun()) return;
            if (outcome.sent) {
                setRallyFarmStatus(run, describeFarmSend(farmData, selection, 'ataque confirmado', assistant));
                nextDelay = randomizedAttackDelay();
            } else if (outcome.noTroops) {
                const exhausted = shouldLeaveVillageAfterNoTroops(task.model);
                if (assistant) leaveVillage = exhausted;
                else finishRequested = exhausted;
                const message = `Modelo ${task.model.toUpperCase()} · ${outcome.message || 'Tropas insuficientes nesta aldeia.'}`;
                setRallyFarmStatus(run, exhausted && !assistant ? `${message} · ${describeRallyFarmStop(farmData, selection)}` : message);
                nextDelay = 50;
            } else if (outcome.rateLimited) {
                nextDelay = APP.commandRateWindowMs + APP.commandRateSafetyMs;
            } else if (outcome.sourceUnavailable) {
                setRallyFarmStatus(run, outcome.message || 'Formulário de ataque indisponível.');
                notify('error', outcome.message);
                leaveVillage = true;
            } else if (!outcome.cancelled && !outcome.captcha && !outcome.uncertain) {
                const current = readRunState();
                if (!isSameFarmRound(current, run)) return;
                const key = farmTargetIdentity(task.target);
                const refusals = current.round.refusedModels[key] ??= {};
                const message = String(outcome.message || '').trim().slice(0, 160) || 'O jogo recusou o ataque.';
                refusals[task.model] = message;
                current.round.farmStatus = `Modelo ${task.model.toUpperCase()} · ${formatFarmTarget(task.target)} · ${message}`;
                writeRunState(current);
                console.warn(`[${APP.shortName}] Envio do modelo ${task.model.toUpperCase()} recusado para ${key}.`, message);
            }
        } catch (error) {
            if (generation !== state.farmGeneration || !automationCanRun()) return;
            const message = getAutomationErrorMessage(error);
            setRallyFarmStatus(run, message);
            console.warn(`[${APP.shortName}] Não foi possível preparar os ataques desta aldeia.`, error);
            notify('error', message);
            finishRequested = true;
        } finally {
            if (generation !== state.farmGeneration) return;
            state.farmRunning = false;
            if (automationCanRun() && state.ownsWorker) {
                if (leaveVillage) {
                    if (state.settings.wallBreaker.enabled) finishCurrentVillageFarm();
                    else completeCurrentVillage();
                }
                else if (finishRequested) finishCurrentVillageFarm();
                else scheduleFarmStep(nextDelay);
            }
        }
    }

    function resumeRoundWorkflow() {
        if (!automationCanRun() || !state.ownsWorker || state.navigatingWorker) return;
        const run = ensureRunState();
        if (run.round.phase === 'waiting') {
            if (isManagedWorker()) closeManagedWorkerWindow(750);
            else scheduleRoundWait(run);
            return;
        }

        if (run.round.phase === 'start') {
            run.round.mode = state.settings.farm.mode;
            run.round.phase = 'start_reloading';
            writeRunState(run);
            refreshPageForRound();
            return;
        }

        if (!isFarmPage(run.round.mode)) {
            navigateRoundUrl(buildFarmUrl(run.round.currentVillageId || getVillageId(), run.round.mode));
            return;
        }

        if (run.round.mode === 'assistant' && getAssistantFarmAccessState() !== true) {
            stopForUnavailableFarmMode(run.round.mode);
            return;
        }

        if (run.round.phase === 'start_reloading') {
            beginRound(run);
            return;
        }

        const activeTraversalPhases = new Set([
            'farming',
            'breaking_walls',
            'spying',
            'changing_page',
            'changing_village',
        ]);
        const selectedGroupId = String(state.settings?.farm?.groupId || '0');
        if (
            activeTraversalPhases.has(run.round.phase) &&
            (
                run.round.villages.length === 0 ||
                run.round.groupId !== selectedGroupId
            )
        ) {
            run.round.phase = 'start_reloading';
            writeRunState(run);
            refreshPageForRound();
            return;
        }

        if (run.round.phase === 'changing_village') {
            beginVillageAfterNavigation(run);
            return;
        }

        if (run.round.phase === 'changing_page') {
            if (run.round.mode !== 'assistant' || getVillageId() !== run.round.currentVillageId) {
                beginVillageAfterNavigation(run);
            } else if (run.round.assistantPage && run.round.assistantPage !== assistantFarmPageKey()) {
                notify('error', 'O jogo abriu outra página do Assistente de Saque. A ronda desta aldeia terminou.');
                finishCurrentVillageFarm(run);
            } else {
                startFarmPage(run);
            }
            return;
        }

        if (run.round.phase === 'end_reloading') {
            beginRoundPause(run);
            return;
        }

        if (run.round.phase === 'spying') {
            startSpyPhase(run);
            return;
        }

        hideRoundCountdown();
        scheduleFarmStep(150);
    }

    async function beginRound(run) {
        if (state.roundPreparing) return;
        state.roundPreparing = true;
        const generation = state.farmGeneration;
        clearRoundProgress(run);
        run.round.pauseUntil = 0;
        writeRunState(run);
        try {
            const groupId = String(state.settings?.farm?.groupId || '0');
            const data = await fetchGroupData(groupId);
            if (
                generation !== state.farmGeneration ||
                !automationCanRun() ||
                !state.ownsWorker
            ) return;
            if (!data.villages.length) throw new Error('O grupo escolhido não contém aldeias.');

            const currentRun = ensureRunState();
            currentRun.round.groupId = groupId;
            currentRun.round.groupName = data.name;
            currentRun.round.villages = data.villages;
            currentRun.round.completedVillages = [];
            currentRun.round.currentVillageId = data.villages[0];
            currentRun.round.phase = 'changing_village';
            writeRunState(currentRun);
            state.roundPreparing = false;
            navigateToFarmVillage(data.villages[0], currentRun);
        } catch (error) {
            state.roundPreparing = false;
            if (state.captchaPaused) return;
            console.error(`[${APP.shortName}] Não foi possível preparar as aldeias da ronda.`, error);
            notify('error', `Grupo não preparado: ${getAutomationErrorMessage(error).slice(0, 120)}`);
            if (automationCanRun() && state.ownsWorker) beginRoundPause(ensureRunState());
        }
    }

    function finishCurrentVillageFarm(runValue) {
        const run = runValue || ensureRunState();
        run.round.farmCompleted = true;
        finishWallBreakerPhase(run);
    }

    function finishWallBreakerPhase(run) {
        if (!run.round.farmCompleted) {
            run.round.phase = 'farming';
            writeRunState(run);
            scheduleFarmStep(50);
            return;
        }
        writeRunState(run);
        if (state.settings?.spy?.enabled) startSpyPhase(run);
        else completeCurrentVillage(run);
    }

    function readWallJobs() {
        try {
            const jobs = JSON.parse(localStorage.getItem(keys.wallJobs) || '{}');
            if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs)) return {};
            for (const [id, job] of Object.entries(jobs)) {
                if (!job || typeof job !== 'object') {
                    delete jobs[id];
                    continue;
                }
                if (job.stage !== 'done') continue;
                if (job.wall === 0 || job.outcome === 'Muralha a zero') job.wall = 0;
                else job.stage = 'blocked';
            }
            return jobs;
        } catch (_) {
            return {};
        }
    }

    function saveWallJobs(jobs) {
        localStorage.setItem(keys.wallJobs, JSON.stringify(jobs));
    }

    function wallBreakerReservesTarget(target, jobs) {
        const job = jobs[target.id] || (Number.isInteger(target.x) && Number.isInteger(target.y) &&
            Object.values(jobs).find(entry => entry.x === target.x && entry.y === target.y));
        const coordinates = Number.isInteger(target.x) && Number.isInteger(target.y) ? target : job;
        if (!isWithinFarmRadius(coordinates, getEffectiveFarmRadius(state.settings.wallBreaker.radius))) return false;
        if (!job) return target.color === 'yellow';
        if (job.stage !== 'done' || job.wall !== 0) return true;
        return target.color === 'yellow' && isNewerWallReport(target.reportId, job.afterReportId);
    }

    function wallBreakerBlocksFarmSend(target) {
        return state.settings.wallBreaker?.enabled && wallBreakerReservesTarget(target, readWallJobs());
    }

    function wallActionComplete(baseline) {
        return { type: 'done', stage: 'done', wall: 0, baseline, message: 'Muralha a zero' };
    }

    function wallActionBlocked(baseline, message) {
        return { type: 'done', stage: 'blocked', baseline, message };
    }

    function isNewerWallReport(reportId, previousId) {
        return /^\d+$/.test(reportId || '') && /^\d+$/.test(previousId || '') &&
            BigInt(reportId) > BigInt(previousId);
    }

    function buildWallSiegeUnits(config, available = null) {
        const ram = config.siege === 'catapult' ? 0 : 5;
        const catapult = config.siege === 'ram' ? 0 : 5;
        const infantry = 100 - 5 * ram - 8 * catapult;
        if (config.profile === 'offensive') return { axe: infantry, ram, catapult };
        const sword = Math.min(infantry, available?.sword ?? infantry);
        return { sword, spear: infantry - sword, ram, catapult };
    }

    function selectWallAction(target, job, now) {
        if (!job || job.stage === 'done') {
            if (target?.color === 'yellow' && (!job || isNewerWallReport(target.reportId, job.afterReportId))) {
                return { type: 'scout', baseline: target.reportId };
            }
            return null;
        }
        if (job.stage === 'blocked') {
            if (!target || !isWallReportFromOrigin(target, job) || !isWallScoutReport(target) ||
                !wallReportMatchesBaseline(target.reportId, job)) return null;
            if (target.allTroopsLost || !Number.isInteger(target.wall)) return null;
            if (target.wall === 0) return wallActionComplete(target.reportId);
            return { type: 'advance', stage: 'ready', baseline: target.reportId, wall: target.wall };
        }
        if (job.stage === 'scouting' || job.stage === 'sieging' || job.stage === 'verifying') {
            const newer = isNewerWallReport(target?.reportId, job.afterReportId);
            const fromOrigin = newer && isWallReportFromOrigin(target, job);
            if (job.stage === 'sieging') {
                if (fromOrigin && target.siegeReport) {
                    if (target.wallDamage === 0) return wallActionComplete(target.reportId);
                    if (target.allTroopsLost) return wallActionBlocked(target.reportId, 'O último cerco perdeu todas as tropas');
                    if (now < job.reviewAt) return null;
                    if (Number.isInteger(target.wallDamage)) {
                        if (target.wallDamage >= job.wall) return wallActionBlocked(target.reportId, 'Sem progresso no último cerco');
                        return { type: 'advance', stage: 'ready', baseline: target.reportId, wall: target.wallDamage };
                    }
                }
                if (now < job.reviewAt) return null;
                return { type: 'scout', stage: 'verifying', baseline: newer ? target.reportId : job.afterReportId };
            }
            if (fromOrigin && isWallScoutReport(target)) {
                if (target.allTroopsLost) return wallActionBlocked(target.reportId, 'O batedor perdeu-se');
                if (!Number.isInteger(target.wall)) return wallActionBlocked(target.reportId, 'O relatório azul não revelou o nível da muralha');
                if (target.wall === 0) return wallActionComplete(target.reportId);
                if (job.stage === 'verifying' && target.wall >= job.wall) {
                    return wallActionBlocked(target.reportId, 'Sem progresso no último cerco');
                }
                return { type: 'advance', stage: 'ready', baseline: target.reportId, wall: target.wall };
            }
            if (now - job.reviewAt >= APP.wallReportWaitMs) {
                return wallActionBlocked(job.afterReportId, 'Relatório de espionagem indisponível');
            }
            return null;
        }
        if (job.stage === 'ready' && Number.isInteger(job.wall) && job.wall > 0) {
            return { type: 'siege', baseline: job.afterReportId, wall: job.wall };
        }
        return null;
    }

    function isWallReportFromOrigin(report, job) {
        if (report.sourceId) return report.sourceId === job.sourceId;
        return Boolean(job.sourceCoord && report.sourceCoord === job.sourceCoord);
    }

    function isWallScoutReport(report) {
        if (report.soloScout && report.allTroopsLost) return true;
        if (report.soloScout && Number.isInteger(report.scoutWall) &&
            !['red', 'redBlue', 'redYellow'].includes(report.color)) return true;
        return report.color === 'blue' && (report.soloScout || report.troopsRead === false);
    }

    async function getWallReports(run, villages, jobs, radius) {
        const key = `${farmTargetCacheKey(run)}:${radius}`;
        const cached = state.wallReportLoad;
        if (cached?.key !== key || Date.now() >= cached.expiresAt) {
            const pending = new Map(villages.flatMap(village => {
                const job = jobs[village.id];
                return job && ['blocked', 'scouting', 'sieging', 'verifying'].includes(job.stage)
                    ? [[`${village.x}|${village.y}`, job]] : [];
            }));
            if (!pending.size) return new Map();
            const reports = await loadRecentFarmReportTargets(villages, pending);
            state.wallReportLoad = { key, expiresAt: Date.now() + APP.wallReportRefreshMs, reports };
        }
        return state.wallReportLoad.reports;
    }

    async function runWallBreakerPhase(run) {
        const config = state.settings.wallBreaker;
        const generation = state.farmGeneration;
        const sourceId = getVillageId();
        const canContinue = () => {
            const current = state.settings?.wallBreaker;
            return generation === state.farmGeneration && automationCanRun() && state.ownsWorker &&
                getVillageId() === sourceId && current?.enabled &&
                current.profile === config.profile && current.siege === config.siege && current.radius === config.radius;
        };
        if (!config.enabled) {
            finishWallBreakerPhase(run);
            return;
        }
        state.farmRunning = true;
        let nextDelay = 0;
        try {
            const origin = getOriginCoordinates();
            if (!origin) throw new Error('Não foi possível ler a aldeia de origem.');
            const jobs = readWallJobs();
            for (const job of Object.values(jobs)) {
                if (!job.sourceCoord && job.sourceId === sourceId) job.sourceCoord = `${origin.x}|${origin.y}`;
            }
            const data = await getRoundMapFarmData(run);
            if (!canContinue()) return;
            const radius = getEffectiveFarmRadius(config.radius);
            const nearbyVillages = data.villages.filter(village => village.distance > 0 && village.distance <= radius);
            const wallReports = await getWallReports(run, nearbyVillages, jobs, radius);
            if (!canContinue()) return;
            const reportsByVillage = new Map(data.targets.map(target => [String(target.id), target]));
            const mapVillages = new Map(data.villages.map(village => [String(village.id), village]));
            let removedJobs = false;
            for (const [id, job] of Object.entries(jobs)) {
                const village = mapVillages.get(id);
                if (!village || village.x !== job.x || village.y !== job.y) {
                    delete jobs[id];
                    removedJobs = true;
                }
            }
            if (removedJobs) saveWallJobs(jobs);
            let homeUnits = null;
            let observed = '';
            let waiting = '';
            const missingTroops = new Set();
            for (const village of nearbyVillages) {
                const { distance } = village;
                const id = String(village.id);
                const job = jobs[id];
                const report = reportsByVillage.get(id);
                if (!report && (!job || job.stage === 'done')) continue;
                const coordinates = `${village.x}|${village.y}`;
                const relevantReport = job && job.stage !== 'done' ? wallReports.get(id) : report;
                const action = selectWallAction(relevantReport, job, Date.now());
                if (!action) {
                    if (job?.stage === 'scouting' || job?.stage === 'verifying') waiting ||= `${coordinates} · A aguardar o relatório do batedor`;
                    if (job?.stage === 'sieging') waiting ||= `${coordinates} · Cerco enviado · a aguardar o resultado ou o regresso`;
                    if (job?.stage === 'blocked') waiting ||= `${coordinates} · ${job.outcome || 'A aguardar confirmação do nível da muralha'}`;
                    continue;
                }
                if (action.type === 'advance' || action.type === 'done') {
                    jobs[id] = {
                        ...job, stage: action.stage || 'done', wall: action.wall ?? job.wall,
                        afterReportId: action.baseline,
                        outcome: action.message || '',
                    };
                    saveWallJobs(jobs);
                    if (action.type === 'done') {
                        observed = `${coordinates} · ${action.message}`;
                        continue;
                    }
                    action.type = 'siege';
                }
                if (missingTroops.has(action.type)) continue;
                if (action.type === 'siege' && !homeUnits && config.profile === 'defensive') {
                    homeUnits = await readWallTroopAvailability(sourceId);
                    if (!canContinue()) return;
                }
                const scouting = action.type === 'scout';
                const units = scouting ? { spy: 1 } : buildWallSiegeUnits(config, homeUnits);
                const unitSpeed = await loadWorldUnitSpeed();
                if (!canContinue()) return;
                const canSend = () => canContinue() &&
                    isWithinFarmRadius(village, getEffectiveFarmRadius(config.radius));
                const result = await sendRallyFarmAttack(village, units, sourceId, canSend,
                    units.catapult ? { catapultBuilding: 'wall' } : undefined);
                if (result.uncertain || result.sent) {
                    const travelMs = distance * getFarmUnitsTravelSpeed(units) * 60000 * unitSpeed;
                    jobs[id] = {
                        x: village.x, y: village.y, sourceId, afterReportId: action.baseline,
                        sourceCoord: `${origin.x}|${origin.y}`,
                        wall: action.wall ?? job?.wall ?? null,
                        reviewAt: Date.now() + Math.ceil(travelMs) * (scouting ? 1 : 2) + APP.impactSafetyMs,
                        stage: scouting ? action.stage || 'scouting' : 'sieging',
                    };
                    saveWallJobs(jobs);
                }
                if (result.uncertain) {
                    stopWithWorkerNotice('O jogo não confirmou o envio de Partir Muralhas. Verifica os comandos na Praça de Reuniões.', !result.captcha);
                    return;
                }
                if (!canContinue()) return;
                if (result.sent) {
                    addConfirmedTargetCommand(village);
                    const destination = `${coordinates} (${formatFarmDistance(distance)})`;
                    observed = scouting ? `${destination} · Batedor enviado` : `${destination} · Cerco enviado contra a muralha de nível ${action.wall}`;
                    nextDelay = randomizedAttackDelay();
                } else if (result.rateLimited) {
                    nextDelay = APP.commandRateWindowMs + APP.commandRateSafetyMs;
                    observed = result.message;
                } else {
                    observed = `${coordinates} · ${result.message || 'Envio adiado'}`;
                    if (result.noTroops) {
                        missingTroops.add(action.type);
                        continue;
                    }
                    if (!result.captcha && !result.cancelled && !result.sourceUnavailable) continue;
                }
                break;
            }
            const current = ensureRunState();
            if (!observed) {
                observed = waiting || (nearbyVillages.length ? current.round.wallStatus : '') || 'Sem aldeias elegíveis no raio';
            }
            current.round.wallStatus = observed;
            writeRunState(current);
        } catch (error) {
            if (canContinue()) {
                const current = ensureRunState();
                current.round.wallStatus = getAutomationErrorMessage(error);
                writeRunState(current);
                console.warn(`[${APP.shortName}] Partir Muralhas.`, error);
            }
        } finally {
            if (generation === state.farmGeneration) {
                state.farmRunning = false;
                if (automationCanRun() && state.ownsWorker) {
                    if (nextDelay && state.settings.wallBreaker.enabled) scheduleFarmStep(nextDelay);
                    else finishWallBreakerPhase(ensureRunState());
                }
            }
        }
    }

    async function readWallTroopAvailability(sourceId) {
        const page = await requestBackgroundPage(buildActiveCommandsUrl(sourceId, 'command'), APP.requestTimeoutMs);
        const url = new URL(page.url, window.location.href);
        const form = new DOMParser().parseFromString(page.text, 'text/html').querySelector('#command-data-form');
        if (url.origin !== window.location.origin || url.searchParams.get('village') !== sourceId || !form) {
            throw new Error('Não foi possível ler as tropas da aldeia de origem.');
        }
        const field = form && findRallyUnitInput(form, 'sword');
        if (!field) return { sword: 0 };
        const sword = field.disabled ? 0 : readRallyUnitCount(field, form.querySelector('#units_entry_all_sword'));
        return { sword };
    }

    function markFarmModelExhausted(model) {
        if (!['a', 'b', 'c'].includes(model)) return ensureRunState();
        const run = ensureRunState();
        if (!run.round.exhaustedModels.includes(model)) {
            run.round.exhaustedModels.push(model);
            writeRunState(run);
        }
        return run;
    }

    function hasUsableFarmModel(runValue) {
        const run = runValue || ensureRunState();
        const exhausted = new Set(run.round.exhaustedModels || []);
        return Object.keys(state.settings.models).some(model => (
            !exhausted.has(model) && farmModelIsConfigured(state.settings.models[model], run.round.mode)
        ));
    }

    function farmModelIsConfigured(config, mode = 'rally') {
        return Boolean(config?.enabled && (mode === 'assistant' || Object.values(config.units).some(amount => amount > 0)));
    }

    function hasConfiguredFarmWork(mode) {
        const settings = state.settings || loadSettings();
        return settings.spy.enabled || settings.wallBreaker.enabled ||
            Object.values(settings.models).some(model => farmModelIsConfigured(model, mode));
    }

    function missingFarmWorkMessage(mode) {
        return mode === 'assistant'
            ? 'Ativa um modelo A/B/C, o Modelo Espião BB ou Partir Muralhas.'
            : 'Define tropas num modelo ativo ou ativa o Modelo Espião BB ou Partir Muralhas.';
    }

    function shouldLeaveVillageAfterNoTroops(model) {
        const run = markFarmModelExhausted(model);
        return !hasUsableFarmModel(run);
    }

    function startSpyPhase(runValue) {
        const run = runValue || ensureRunState();
        if (!run.round.farmCompleted) {
            cancelSpyWork();
            run.round.phase = 'farming';
            writeRunState(run);
            scheduleFarmStep(100);
            return;
        }

        const config = state.settings?.spy || loadSettings().spy;
        if (!config.enabled) {
            cancelSpyWork();
            completeCurrentVillage(run);
            return;
        }
        if (state.spyRunning || !automationCanRun() || !state.ownsWorker) return;

        run.round.phase = 'spying';
        run.round.pauseUntil = 0;
        run.round.spy = normalizeRoundSpy(run.round.spy);
        writeRunState(run);

        const generation = state.farmGeneration;
        state.spyRunning = true;
        setSpyStatus('A preparar…');

        runSpyPhase(generation).then(result => {
            if (generation !== state.farmGeneration) return;
            state.spyRunning = false;
            setSpyStatus(result?.noTroops ? 'Tropas insuficientes' : 'Pronto');
            if (automationCanRun() && state.ownsWorker) {
                completeCurrentVillage(ensureRunState());
            }
        }).catch(error => {
            if (generation !== state.farmGeneration) return;
            state.spyRunning = false;
            const message = getAutomationErrorMessage(error);
            setSpyStatus('Ignorado nesta ronda');
            console.error(`[${APP.shortName}] A espionagem BB foi ignorada nesta ronda.`, error);
            notify('error', `Espionagem BB ignorada: ${message.slice(0, 120)}`);
            if (automationCanRun() && state.ownsWorker) {
                completeCurrentVillage(ensureRunState());
            }
        });
    }

    function cancelSpyWork() {
        if (state.spyRunning || state.spyAbortController) state.farmGeneration += 1;
        state.spyAbortController?.abort();
        state.spyAbortController = null;
        state.spyRunning = false;
        setSpyStatus(state.settings?.spy?.enabled ? 'Pronto' : 'Inativo');
    }

    async function runSpyPhase(generation) {
        const origin = getOriginCoordinates();
        const sourceId = getVillageId();
        if (!origin || !/^\d+$/.test(sourceId)) {
            throw new Error('Não foi possível identificar a aldeia de origem.');
        }

        const initialRun = ensureRunState();
        const config = state.settings.spy;
        const availableSlots = Math.max(0, config.maxAttacks - getActiveAttackCount('spy'));
        if (availableSlots === 0) {
            return { sent: initialRun.round.spy.sent, reason: 'máximo de ataques em curso atingido' };
        }
        const unitSpeed = await loadWorldUnitSpeed();

        const usesReports = initialRun.round.mode === 'rally';
        setSpyStatus(usesReports ? 'A procurar bárbaras sem relatório…' : 'A ler o mapa…');
        const mapData = usesReports ? await getRoundMapFarmData(initialRun) : null;
        const villages = mapData ? mapData.villages : await fetchBarbarianVillages();
        if (generation !== state.farmGeneration || !automationCanRun() || !state.ownsWorker) {
            return { sent: initialRun.round.spy.sent, reason: 'interrompido' };
        }

        const reportedIds = new Set(mapData?.targets.map(target => String(target.id)));
        for (const id of mapData?.unresolvedIds || []) reportedIds.add(String(id));
        const wallJobs = state.settings.wallBreaker?.enabled ? readWallJobs() : null;
        const history = readSpyHistory();
        const attempted = initialRun.round.spy.attempted;
        const radius = getEffectiveFarmRadius(config.radius);
        const candidates = villages.map(village => ({
            ...village,
            distance: Math.hypot(village.x - origin.x, village.y - origin.y),
        })).filter(village => (
            village.distance <= radius &&
            village.distance > 0 &&
            String(village.id) !== sourceId &&
            !reportedIds.has(String(village.id)) &&
            !initialRun.round.targets[`coord:${village.x}|${village.y}`]?.withoutReport &&
            (!wallJobs || !wallBreakerReservesTarget(village, wallJobs)) &&
            !history[String(village.id)] &&
            !attempted[String(village.id)]
        )).sort(compareFarmDistance).slice(0, availableSlots);

        if (candidates.length === 0) {
            setSpyStatus(usesReports ? 'Sem novas BB sem relatório no raio' : 'Sem novas BB no raio');
            return { sent: initialRun.round.spy.sent, reason: 'sem candidatas' };
        }

        let sentNow = 0;
        let noTroops = false;
        for (let index = 0; index < candidates.length; index += 1) {
            const currentConfig = state.settings?.spy;
            if (
                generation !== state.farmGeneration ||
                !automationCanRun() ||
                !state.ownsWorker ||
                !currentConfig?.enabled
            ) {
                break;
            }

            const run = ensureRunState();
            if (getActiveAttackCount('spy') >= currentConfig.maxAttacks) break;
            const target = candidates[index];
            if (target.distance > getEffectiveFarmRadius(currentConfig.radius)) break;
            const units = { spy: currentConfig.scoutsPerVillage, light: currentConfig.lightPerVillage };
            setSpyStatus(`${index + 1}/${candidates.length} · ${target.x}|${target.y} (${formatFarmDistance(target.distance)})`);

            try {
                const sent = await sendDirectSpyAttack(target, units, sourceId, usesReports);
                if (!sent) break;
            } catch (error) {
                if (usesReports && (generation !== state.farmGeneration || !automationCanRun())) break;
                const message = getAutomationErrorMessage(error);
                run.round.spy.attempted[String(target.id)] = message.slice(0, 40) || 'erro';
                writeRunState(run);
                if (isNoTroopsMessage(message) || errorMeansNoScouts(message)) {
                    noTroops = true;
                    break;
                }
                if (errorMeansPlayerVillage(message)) continue;
                throw error;
            }

            run.round.spy.sent += 1;
            run.round.spy.attempted[String(target.id)] = 'enviado';
            registerActiveAttack({
                model: 'spy',
                sourceId,
                targetKey: `village:${target.id}`,
                targetCoord: `${target.x}|${target.y}`,
                distance: target.distance,
                minutesPerField: getFarmUnitsTravelSpeed(units),
                unitSpeed,
            });
            writeRunState(run);
            history[String(target.id)] = Date.now();
            writeSpyHistory(history);
            sentNow += 1;
            console.info(
                `[${APP.shortName}] Espionagem BB enviada para ${target.x}|${target.y} ` +
                `(${target.distance.toFixed(1)} campos), com ${units.spy} batedor(es)` +
                (units.light > 0 ? ` e ${units.light} de cavalaria ligeira.` : '.')
            );

            if (index < candidates.length - 1) {
                await delay(randomizedSpyDelay(currentConfig.intervalMs));
            }
        }

        return {
            sent: ensureRunState().round.spy.sent,
            sentNow,
            noTroops,
            reason: noTroops ? 'tropas insuficientes' : 'concluído',
        };
    }

    function fetchBarbarianVillages() {
        return fetchMapVillages('0');
    }

    async function fetchMapVillages(ownerId) {
        const url = new URL('/map/village.txt', window.location.origin).href;
        const response = await requestBackgroundPage(url, APP.requestTimeoutMs);
        if (new URL(response.url).href !== url) throw new Error('O jogo não devolveu a lista de aldeias do mapa.');
        const villages = [];
        response.text.split(/\r?\n/).forEach(line => {
            const fields = line.split(',');
            if (fields.length < 5 || fields[4] !== ownerId) return;
            const id = Number(fields[0]);
            const coordinates = parseMapCoordinates(fields[2], fields[3]);
            if (Number.isSafeInteger(id) && id > 0 && coordinates) {
                villages.push({ id, ...coordinates });
            }
        });
        return villages;
    }

    async function sendDirectSpyAttack(target, units, sourceId, verifyMapTarget = false) {
        const generation = state.farmGeneration;
        const canSend = () => {
            const config = state.settings?.spy;
            return generation === state.farmGeneration && automationCanRun() && state.ownsWorker &&
                config?.enabled && getVillageId() === sourceId &&
                isWithinFarmRadius(target, getEffectiveFarmRadius(config.radius));
        };
        if (!canSend()) return false;
        const initialUrl = buildDirectAttackUrl(target.id, sourceId);
        const initialPage = await requestGamePage(initialUrl, { method: 'GET' }, APP.requestTimeoutMs);
        const initialDocument = new DOMParser().parseFromString(initialPage.text, 'text/html');
        const commandForm = initialDocument.querySelector('#command-data-form');
        if (!commandForm) {
            throw new Error(extractGamePageError(initialDocument) || 'Formulário de ataque indisponível.');
        }

        const commandData = serializeGameForm(commandForm);
        applySpyTroops(commandData, units);
        applyDirectAttackTarget(commandForm, commandData, target);
        addGameSubmitControl(commandForm, commandData, ['attack']);
        if (!canSend()) return false;
        const confirmationPage = await submitGameForm(
            commandForm,
            initialPage.url,
            commandData,
            APP.requestTimeoutMs
        );
        const confirmationDocument = new DOMParser().parseFromString(confirmationPage.text, 'text/html');
        const confirmationForm = confirmationDocument.querySelector(
            '#command-confirm-form, form[action*="action=command"]'
        );
        if (!confirmationForm) {
            throw new Error(
                extractGamePageError(confirmationDocument) ||
                'O jogo não apresentou a confirmação da espionagem.'
            );
        }
        if (verifyMapTarget) {
            const destination = { ...target, id: String(target.id) };
            const error = rallyAttackDestinationError(confirmationForm, destination, sourceId, true);
            if (error) throw new Error(error);
        }

        const confirmationData = serializeGameForm(confirmationForm);
        applySpyTroops(confirmationData, units);
        applyDirectAttackTarget(confirmationForm, confirmationData, target);
        addGameSubmitControl(confirmationForm, confirmationData, ['submit', 'send', 'attack']);
        await reserveCommandSendSlot();
        if (!canSend()) return false;
        const finalPage = await submitGameForm(
            confirmationForm,
            confirmationPage.url,
            confirmationData,
            APP.requestTimeoutMs
        );
        const finalDocument = new DOMParser().parseFromString(finalPage.text, 'text/html');
        const finalError = extractGamePageError(finalDocument);
        if (finalError || finalDocument.querySelector('#command-confirm-form')) {
            throw new Error(finalError || 'A espionagem não foi confirmada pelo jogo.');
        }
        return true;
    }

    function applySpyTroops(data, units) {
        data.set('spy', String(units.spy));
        if (units.light > 0) data.set('light', String(units.light));
        else data.delete('light');
    }

    function applyDirectAttackTarget(form, data, target) {
        const id = String(target.id);
        const coordinates = `${target.x}|${target.y}`;

        // O formulário do Ponto de Encontro nem sempre inclui o campo oculto
        // quando é carregado em segundo plano. O ID tem de seguir sempre no POST.
        data.set('target', id);
        if (form.querySelector('[name="target_id"]')) data.set('target_id', id);
        if (form.querySelector('[name="x"]')) data.set('x', String(target.x));
        if (form.querySelector('[name="y"]')) data.set('y', String(target.y));
        if (form.querySelector('[name="target_x"]')) data.set('target_x', String(target.x));
        if (form.querySelector('[name="target_y"]')) data.set('target_y', String(target.y));
        if (form.querySelector('[name="input"]')) data.set('input', coordinates);
    }

    function buildDirectAttackUrl(targetId, sourceId) {
        const url = window.game_data?.link_base_pure
            ? new URL(`${window.game_data.link_base_pure}place`, window.location.href)
            : new URL(window.location.href);
        url.searchParams.set('screen', 'place');
        url.searchParams.set('village', sourceId);
        url.searchParams.set('target', String(targetId));
        return url.href;
    }

    function serializeGameForm(form) {
        const data = new URLSearchParams();
        form.querySelectorAll('input,select,textarea').forEach(field => {
            if (!field.name || field.disabled) return;
            const type = String(field.type || '').toLowerCase();
            if (['submit', 'button', 'image', 'reset', 'file'].includes(type)) return;
            if ((type === 'checkbox' || type === 'radio') && !field.checked) return;
            if (field instanceof HTMLSelectElement && field.multiple) {
                Array.from(field.options).forEach(option => {
                    if (option.selected) data.append(field.name, option.value);
                });
            } else {
                data.append(field.name, field.value);
            }
        });
        return data;
    }

    function addGameSubmitControl(form, data, names) {
        for (const name of names) {
            const control = form.querySelector(`button[name="${name}"],input[name="${name}"]`);
            if (control) {
                data.set(name, control.value || '1');
                return;
            }
        }
    }

    async function submitGameForm(form, baseUrl, data, timeoutMs) {
        const url = new URL(form.getAttribute('action') || baseUrl, baseUrl);
        const method = String(form.method || 'POST').toUpperCase();
        if (method === 'GET') {
            data.forEach((value, key) => url.searchParams.append(key, value));
            return requestGamePage(url.href, { method: 'GET' }, timeoutMs);
        }
        return requestGamePage(url.href, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body: data.toString(),
        }, timeoutMs);
    }

    async function requestGamePage(url, options, timeoutMs) {
        if (state.captchaPaused) throw new Error('Automação pausada por verificação/CAPTCHA.');
        const controller = new AbortController();
        state.spyAbortController = controller;
        const timer = window.setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(url, {
                credentials: 'same-origin',
                redirect: 'follow',
                ...options,
                signal: controller.signal,
            });
            const text = await response.text();
            if (responseHasCaptcha(text)) {
                pauseForCaptcha('resposta do jogo', true);
                throw new Error('O jogo pediu uma verificação/CAPTCHA.');
            }
            if (!response.ok) throw new Error(`Pedido recusado pelo jogo (${response.status}).`);
            return { text, url: response.url || url };
        } catch (error) {
            if (error?.name === 'AbortError') throw new Error('O pedido ao jogo excedeu o tempo limite.');
            throw error;
        } finally {
            window.clearTimeout(timer);
            if (state.spyAbortController === controller) state.spyAbortController = null;
        }
    }

    async function requestBackgroundPage(url, timeoutMs) {
        if (state.captchaPaused) throw new Error('Automação pausada por verificação/CAPTCHA.');
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(url, {
                method: 'GET',
                credentials: 'same-origin',
                redirect: 'follow',
                cache: 'no-store',
                signal: controller.signal,
            });
            const text = await response.text();
            if (responseHasCaptcha(text)) {
                pauseForCaptcha('resposta do jogo', true);
                throw new Error('O jogo pediu uma verificação/CAPTCHA.');
            }
            if (!response.ok) throw new Error(`Pedido recusado pelo jogo (${response.status}).`);
            return { text, url: response.url || url };
        } catch (error) {
            if (error?.name === 'AbortError') throw new Error('O pedido ao jogo excedeu o tempo limite.');
            throw error;
        } finally {
            window.clearTimeout(timer);
        }
    }

    function extractGamePageError(documentValue) {
        return String(documentValue.querySelector(
            '#error,.error_box,.error-message,.error-msg'
        )?.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function readSpyHistory() {
        const now = Date.now();
        const clean = {};
        try {
            const stored = JSON.parse(localStorage.getItem(keys.spyHistory) || '{}');
            Object.entries(stored || {}).slice(0, 10000).forEach(([id, timestamp]) => {
                const moment = Number(timestamp);
                if (/^\d+$/.test(id) && moment > 0 && now - moment < APP.spyHistoryMs) {
                    clean[id] = moment;
                }
            });
        } catch (_) {
            // Um histórico inválido é simplesmente reconstruído.
        }
        writeSpyHistory(clean);
        return clean;
    }

    function writeSpyHistory(history) {
        localStorage.setItem(keys.spyHistory, JSON.stringify(history || {}));
    }

    function randomizedSpyDelay(baseMs) {
        const base = Math.max(APP.minAttackMs, Number(baseMs) || APP.defaultAttackMs);
        const variation = base * 0.10;
        return Math.round(base - variation + (Math.random() * variation * 2));
    }

    function getAutomationErrorMessage(error) {
        if (!error) return 'erro desconhecido';
        if (typeof error === 'string') return error;
        return String(error.message || error.error || error.responseText || error);
    }

    function errorMeansNoScouts(message) {
        return /(?:not enough units|insufficient troops|tropas insuficientes|unidades insuficientes|não há tropas|não existem tropas|batedores insuficientes|no hay suficientes unidades|nicht genügend einheiten|pas assez d.unités)/i.test(
            String(message || '')
        );
    }

    function errorMeansPlayerVillage(message) {
        return /(?:aldeia alvo agora pertence a um jogador|attack villages owned by players|atacar aldeias? (?:pertencentes a|de|que pertencem a) jogadores|atacar aldeas?.*jugadores|d.rfer.*spieler|villages?.*joueurs)/i.test(
            String(message || '')
        );
    }

    async function beginVillageAfterNavigation(runValue) {
        const run = runValue || ensureRunState();
        const expected = String(run.round.currentVillageId || '');
        const current = getVillageId();
        if ((expected && current !== expected) || (run.round.mode === 'assistant' && assistantFarmPageKey() !== 'page:0')) {
            navigateToFarmVillage(expected || current, run);
            return;
        }
        if (state.villagePreparing) return;

        state.villagePreparing = true;
        const generation = state.farmGeneration;
        try {
            await syncActiveAttacksWithGame(true);
            if (
                generation !== state.farmGeneration ||
                !automationCanRun() ||
                !state.ownsWorker ||
                getVillageId() !== current
            ) return;

            const currentRun = ensureRunState();
            currentRun.round.currentVillageId = current;
            currentRun.round.exhaustedModels = [];
            resetRoundTargetCapacity(currentRun);
            currentRun.round.assistantPage = '';
            startFarmPage(currentRun);
        } finally {
            state.villagePreparing = false;
        }
    }

    function startFarmPage(run) {
        run.round.assistantPage = '';
        const newVillage = run.round.phase === 'changing_village';
        if (newVillage) run.round.farmStatus = '';
        run.round.phase = newVillage && state.settings.wallBreaker?.enabled ? 'breaking_walls' : 'farming';
        run.round.farmCompleted = false;
        run.round.pauseUntil = 0;
        writeRunState(run);
        hideRoundCountdown();
        scheduleFarmStep(200);
    }

    function navigateToAssistantTargetPage(task) {
        try {
            saveAssistantPageIndex(state.assistantPageIndex);
        } catch (_) {
            throw new Error('Não foi possível guardar a ordem dos alvos para mudar de página no Assistente de Saque.');
        }
        const run = ensureRunState();
        run.round.assistantPage = task.pageKey;
        run.round.phase = 'changing_page';
        writeRunState(run);
        navigateRoundUrl(task.pageUrl);
    }

    function completeCurrentVillage(runValue) {
        const run = runValue || ensureRunState();
        const current = getVillageId() || run.round.currentVillageId;
        if (current && !run.round.completedVillages.includes(current)) {
            run.round.completedVillages.push(current);
        }
        const nextVillage = run.round.villages.find(id => !run.round.completedVillages.includes(id));
        if (nextVillage) {
            run.round.currentVillageId = nextVillage;
            resetRoundTargetCapacity(run);
            run.round.farmCompleted = false;
            run.round.phase = 'changing_village';
            writeRunState(run);
            navigateToFarmVillage(nextVillage, run);
            return;
        }
        beginRoundPause(run);
    }

    function navigateToFarmVillage(villageId, runValue) {
        const id = String(villageId || '');
        if (!/^\d+$/.test(id) || !automationCanRun() || !state.ownsWorker) return;
        const run = runValue || ensureRunState();
        run.round.currentVillageId = id;
        run.round.phase = 'changing_village';
        writeRunState(run);

        const mode = run.round.mode;
        const url = buildFarmUrl(id, mode);
        const alreadyThere = getVillageId() === id && isFarmPage(mode) &&
            (mode !== 'assistant' || assistantFarmPageKey() === 'page:0');
        if (alreadyThere) {
            window.setTimeout(() => {
                if (automationCanRun() && state.ownsWorker) beginVillageAfterNavigation(ensureRunState());
            }, 50);
            return;
        }
        navigateRoundUrl(url);
    }

    function navigateRoundUrl(url) {
        if (!automationCanRun() || !state.ownsWorker) return;
        state.navigatingWorker = true;
        state.farmGeneration += 1;
        const generation = state.farmGeneration;
        clearFarmTimer();
        clearRoundTimer();
        state.farmRunning = false;
        state.spyRunning = false;
        state.roundPreparing = false;
        state.villagePreparing = false;
        window.setTimeout(() => {
            if (!automationCanRun() || !state.ownsWorker || generation !== state.farmGeneration) return;
            const destination = new URL(url, window.location.href);
            destination.searchParams.set(workerUrlParameter, '1');
            markWorkerNavigation(destination.href);
            try {
                window.location.assign(destination.href);
            } catch (error) {
                console.warn(`[${APP.shortName}] Falha ao mudar de aldeia.`, error);
                stopWithWorkerNotice('Não foi possível abrir a próxima página do AutoFarm.', false);
            }
        }, 80);
    }

    function beginRoundPause(run) {
        if (!automationCanRun() || !state.ownsWorker) return;
        const settings = state.settings || loadSettings();
        run.round.phase = 'waiting';
        run.round.pauseUntil = Date.now() + randomizedRoundPauseMs(settings.general.roundPauseSeconds);
        writeRunState(run);
        showRoundCountdown(Math.ceil((run.round.pauseUntil - Date.now()) / 1000));
        if (isManagedWorker()) {
            const status = state.panel?.querySelector('[data-role="state"]');
            if (status) status.textContent = 'Ronda concluída — a fechar separador';
            closeManagedWorkerWindow(750);
        } else {
            scheduleRoundWait(run);
        }
    }

    function scheduleRoundWait(runValue) {
        clearRoundTimer();
        if (!automationCanRun() || !state.ownsWorker) return;
        const run = runValue || ensureRunState();
        const remaining = Math.max(0, run.round.pauseUntil - Date.now());
        if (remaining <= 0) {
            startNextRound(run);
            return;
        }

        showRoundCountdown(Math.ceil(remaining / 1000));
        const tickDelay = Math.min(1000, remaining);
        const token = state.roundTimerToken;
        state.roundDueAt = Date.now() + tickDelay;
        state.roundTimer = window.setTimeout(() => {
            if (token !== state.roundTimerToken) return;
            state.roundTimer = 0;
            state.roundDueAt = 0;
            if (automationCanRun() && state.ownsWorker) {
                scheduleRoundWait(ensureRunState());
            }
        }, tickDelay);
    }

    function startNextRound(run) {
        if (!automationCanRun() || !state.ownsWorker) return;
        run.round.number += 1;
        run.round.pauseUntil = 0;
        run.round.mode = state.settings.farm.mode;
        resetRoundTargetCapacity(run);
        hideRoundCountdown();
        run.round.phase = 'start_reloading';
        writeRunState(run);
        refreshPageForRound();
    }

    function refreshPageForRound() {
        hideRoundCountdown();
        navigateRoundUrl(buildFarmUrl(getVillageId(), ensureRunState().round.mode));
    }

    function clearRoundProgress(runValue) {
        const run = runValue || ensureRunState();
        run.counts = { a: 0, b: 0, c: 0 };
        resetRoundTargetCapacity(run);
        run.round.farmCompleted = false;
        run.round.spy = { sent: 0, attempted: {} };
        run.round.groupId = '';
        run.round.groupName = '';
        run.round.villages = [];
        run.round.completedVillages = [];
        run.round.currentVillageId = '';
        run.round.exhaustedModels = [];
        run.round.assistantPage = '';
        run.round.farmStatus = '';
        setSpyStatus(state.settings?.spy?.enabled ? 'Pronto' : 'Inativo');
    }

    function resetRoundTargetCapacity(runValue) {
        const run = runValue || ensureRunState();
        run.round.targets = {};
        run.round.refusedModels = {};
        return run;
    }

    function showRoundCountdown(totalSeconds) {
        const display = state.button?.querySelector('[data-auto-farm-countdown]');
        if (!display) return;
        const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
        const minutes = Math.floor(seconds / 60);
        const remainder = String(seconds % 60).padStart(2, '0');
        display.textContent = `${minutes}:${remainder}`;
        display.hidden = false;
    }

    function hideRoundCountdown() {
        const display = state.button?.querySelector('[data-auto-farm-countdown]');
        if (!display) return;
        display.textContent = '';
        display.hidden = true;
    }

    function farmTargetCacheKey(run) {
        return `${run.sessionId}:${run.round.number}:${run.round.groupId}:${run.round.mode}:${getVillageId()}`;
    }

    async function getRoundMapFarmData(run) {
        const key = farmTargetCacheKey(run);
        if (state.mapLoad?.key !== key) {
            state.mapLoad = { key, promise: loadMapFarmData(run) };
        }
        try {
            return await state.mapLoad.promise;
        } catch (error) {
            if (state.captchaPaused && state.mapLoad?.key === key) state.mapLoad = null;
            throw error;
        }
    }

    async function loadMapFarmData(run) {
        const origin = getOriginCoordinates();
        if (!origin) throw new Error('Não foi possível ler as coordenadas da aldeia de origem.');
        const villages = (await fetchBarbarianVillages()).map(village => ({
            ...village,
            distance: Math.hypot(village.x - origin.x, village.y - origin.y),
        })).sort(compareFarmDistance);
        if (!automationCanRun()) throw new Error('A leitura do mapa foi interrompida.');
        if (!villages.length) return { villages, targets: [], farmTargets: [], fallbackTargets: [], scanned: 0, limited: false, unresolvedIds: [] };
        const { targets, scanned, limited, unresolvedIds } = await loadRoundReportTargets(farmTargetCacheKey(run), villages);
        const matched = matchMapFarmReports(villages, targets);
        const matchedById = new Map(matched.map(target => [target.id, target]));
        const unavailableIds = new Set(unresolvedIds.map(String));
        const nearestUnreadableReport = villages.find(village => (
            village.distance > 0 && village.distance <= getEffectiveFarmRadius() && unavailableIds.has(String(village.id))
        ));
        const farmTargets = villages.flatMap(village => {
            const reported = matchedById.get(village.id);
            if (reported) return [reported];
            // Uma leitura parcial só bloqueia a aldeia quando foi identificado um relatório seu que ficou por ler.
            if (unavailableIds.has(String(village.id)) || village.distance <= 0) return [];
            return [{
                ...village,
                key: `coord:${village.x}|${village.y}`,
                barbarian: true,
                withoutReport: true,
            }];
        });
        const fallbackTargets = farmTargets.filter(target => target.withoutReport);
        return { villages, targets: matched, farmTargets, fallbackTargets, scanned, limited, unresolvedIds, nearestUnreadableReport };
    }

    function matchMapFarmReports(villages, reports) {
        const reportsById = new Map(reports.map(report => [String(report.id), report]));
        return villages.flatMap(village => {
            const report = reportsById.get(String(village.id));
            if (!report || report.x !== village.x || report.y !== village.y) return [];
            return [{
                ...report,
                ...village,
                key: `coord:${village.x}|${village.y}`,
                barbarian: true,
            }];
        });
    }

    async function loadRoundReportTargets(key, villages) {
        try {
            const cached = JSON.parse(sessionStorage.getItem(keys.reportTargets) || 'null');
            if (cached?.version === APP.version && cached.key === key && Array.isArray(cached.data?.targets)) {
                return cached.data;
            }
        } catch (_) {
            // Uma sessão sem armazenamento pode voltar a ler os relatórios após navegar.
        }

        const data = await loadRecentFarmReportTargets(villages);
        if (!automationCanRun()) throw new Error('A leitura dos relatórios foi interrompida.');
        try {
            sessionStorage.setItem(keys.reportTargets, JSON.stringify({ version: APP.version, key, data }));
        } catch (_) {
            // O conjunto de alvos continua disponível nesta página.
        }
        return data;
    }

    function selectRallyFarmTask(targets, run) {
        const rejected = { filters: 0, limits: 0, unknownCommands: 0, refused: 0, exhausted: 0 };
        const activeAttacks = readActiveAttacks();
        const sourceId = getVillageId();
        const activeCounts = getActiveAttackCounts(activeAttacks.filter(attack => attack.sourceId === sourceId));
        const models = Object.entries(state.settings.models).filter(([, config]) => farmModelIsConfigured(config));
        const modelsByLoot = {
            full: orderRallyFarmModelsForLoot(models, 'full'),
            partial: orderRallyFarmModelsForLoot(models, 'partial'),
        };
        let sent = 0;
        let nearestSkipped = null;
        let nearestOccupied = null;
        const wallJobs = state.settings.wallBreaker?.enabled ? readWallJobs() : null;

        for (const target of targets) {
            const { distance } = target;
            if (!target.barbarian || !Number.isFinite(distance) || distance <= 0) continue;
            if (isBeyondOccupiedFarmRange(target, nearestOccupied)) break;
            if (distance > getEffectiveFarmRadius()) {
                nearestSkipped ??= { target, reason: 'fora do raio global' };
                break;
            }
            if (wallJobs && wallBreakerReservesTarget(target, wallJobs)) {
                nearestSkipped ??= { target, reason: 'reservada para Partir Muralhas' };
                continue;
            }
            if (farmTargetWasSent(run, target)) {
                sent += 1;
                continue;
            }
            let reason = 'filters';
            let limitReason = '';
            let refusal = '';
            let occupied = null;
            const filterReasons = [];
            let targetActiveCount;
            const matchingOrder = modelsByLoot[target.lootType] || models;
            for (const [model, config] of matchingOrder) {
                const blockedByFilter = getRallyFarmFilterReason(config, target, distance);
                if (blockedByFilter) {
                    filterReasons.push(`modelo ${model.toUpperCase()}, ${blockedByFilter}`);
                    continue;
                }
                const message = getFarmModelRefusal(run, target, model);
                if (message) {
                    refusal ||= `modelo ${model.toUpperCase()} recusado, ${message}`;
                    continue;
                }
                if (run.round.exhaustedModels.includes(model)) {
                    if (reason === 'filters') reason = 'exhausted';
                    continue;
                }
                if (!modelHasCapacity(model, config, activeCounts)) {
                    if (reason !== 'unknownCommands') reason = 'limits';
                    limitReason ||= `modelo ${model.toUpperCase()} no máximo de ataques`;
                    continue;
                }
                if (config.sameVillage.enabled) {
                    targetActiveCount ??= countAttacksForTarget(target);
                    const commandBlock = getFarmTargetCommandBlock(config, targetActiveCount);
                    if (commandBlock) {
                        if (commandBlock.occupied) {
                            occupied ??= { target, reason: commandBlock.reason };
                            if (reason !== 'unknownCommands') reason = 'limits';
                            limitReason = commandBlock.reason;
                        } else {
                            reason = 'unknownCommands';
                        }
                        continue;
                    }
                }
                return { task: { model, target, distance, units: config.units }, rejected, sent, nearestSkipped, nearestOccupied };
            }
            nearestOccupied ??= occupied;
            if (reason === 'filters' && refusal) reason = 'refused';
            rejected[reason] += 1;
            nearestSkipped ??= {
                target,
                reason: {
                    filters: filterReasons.join(' / ') || 'sem modelo ativo com tropas configuradas',
                    limits: limitReason,
                    unknownCommands: 'contagem de ataques indisponível',
                    exhausted: 'tropas insuficientes para o modelo',
                    refused: refusal,
                }[reason],
            };
        }
        return { task: null, rejected, sent, nearestSkipped, nearestOccupied };
    }

    function orderRallyFarmModelsForLoot(models, lootType) {
        const [first, second, ...rest] = models;
        if (first?.[0] !== 'a' || second?.[0] !== 'b') return models;
        const a = first[1].loot;
        const b = second[1].loot;
        return a.full && a.partial && b[lootType] && b.full !== b.partial ? [second, first, ...rest] : models;
    }

    function getRallyFarmFilterReason(config, target, distance) {
        if (distance > getEffectiveFarmRadius()) return 'fora do raio global';
        if (target.withoutReport) {
            if (config.distance.enabled && distance > config.distance.max) return 'fora da distância configurada';
            return config.wall.enabled && config.wall.max < 20 ? 'nível da muralha desconhecido e limite ativo' : null;
        }
        if (!target.color) return 'cor do relatório desconhecida';
        if (!config.reports[target.color]) return 'cor do relatório desativada';
        if (config.distance.enabled && distance > config.distance.max) return 'fora da distância configurada';
        if (config.wall.enabled && !Number.isFinite(target.wall)) return 'nível da muralha desconhecido';
        if (config.wall.enabled && target.wall > config.wall.max) return 'muralha acima do máximo';
        if (matchesFarmLoot(config.loot, target)) return null;
        if (target.lootType === 'full') return 'saque total desativado';
        if (target.lootType === 'partial' || target.lootType === 'scouting') return 'saque parcial desativado';
        return 'tipo de saque desconhecido';
    }

    function matchesFarmLoot(loot, target, assistant = false) {
        if (target.lootType === 'full') return loot.full;
        if (target.lootType === 'partial') return loot.partial;
        // A espionagem sem saque não tem uma capacidade de saque a comparar.
        if (isScoutingReportColor(target.color)) return true;
        if (target.lootType === 'scouting') return loot.partial;
        return assistant ? loot.full || loot.partial : loot.full && loot.partial;
    }

    function compareFarmDistance(first, second) {
        return first.distance - second.distance || Number(first.id) - Number(second.id) || 0;
    }

    function isBeyondOccupiedFarmRange(target, nearestOccupied) {
        return nearestOccupied && target.distance > getOccupiedFarmRange(nearestOccupied.target);
    }

    function getOccupiedFarmRange(target) {
        return target.distance + 1;
    }

    function describeFarmSend(data, { task, nearestSkipped, nearestOccupied }, action, assistant = false) {
        const { target, model, distance } = task;
        const text = `Modelo ${model.toUpperCase()} · ${action} para ${formatFarmTarget(target)} (${formatFarmDistance(distance)})`;
        const source = target.withoutReport ? ' · mapa, sem relatório identificado' : '';
        const skipped = getNearestFarmSkip(assistant ? null : data, nearestSkipped);
        const note = nearestOccupied ? ` · ${describeOccupiedFarmRange(nearestOccupied)}`
            : skipped && compareFarmDistance(skipped.target, target) < 0 ? ` · ${describeFarmSkip(skipped)}` : '';
        return `${text}${source}${note}.`;
    }

    function formatFarmDistance(distance) {
        return `${distance.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} campos`;
    }

    function getNearestFarmSkip(data, skipped) {
        const target = data?.nearestUnreadableReport;
        if (target && (!skipped || compareFarmDistance(target, skipped.target) < 0)) {
            return { target, reason: 'relatório indisponível' };
        }
        return skipped;
    }

    function describeFarmSkip({ target, reason }) {
        return `${formatFarmTarget(target)} ignorada (${reason})`;
    }

    function describeOccupiedFarmRange({ target, reason }) {
        return `${formatFarmTarget(target)} · ${reason} · alvos além de ${formatFarmDistance(getOccupiedFarmRange(target))} adiados`;
    }

    function formatFarmTarget(target) {
        return Number.isInteger(target.x) ? `${target.x}|${target.y}` : `aldeia ${target.id}`;
    }

    function describeRallyFarmStop(data, { rejected, sent, nearestSkipped, nearestOccupied }) {
        if (nearestOccupied) return `${describeOccupiedFarmRange(nearestOccupied)} · nova avaliação na próxima ronda.`;
        const parts = [`${data.targets.length} bárbaras com relatório`, `${sent} envios`];
        const skipped = getNearestFarmSkip(data, nearestSkipped);
        if (skipped) parts.push(describeFarmSkip(skipped));
        if (rejected.filters) parts.push(`${rejected.filters} excluídas pelos filtros`);
        if (rejected.limits) parts.push(`${rejected.limits} no limite de ataques`);
        if (rejected.unknownCommands) parts.push(`${rejected.unknownCommands} sem contagem de ataques verificável`);
        if (rejected.exhausted) parts.push(`${rejected.exhausted} sem tropas para o modelo`);
        if (rejected.refused) parts.push(`${rejected.refused} recusadas pelo jogo`);
        if (data.limited) parts.push(`leitura parcial (${data.scanned} relatórios nesta ronda)`);
        else if (data.scanned) parts.push(`${data.scanned} relatórios analisados`);
        return parts.join(' · ');
    }

    async function getAssistantRoundTargets(run, generation) {
        const key = farmTargetCacheKey(run);
        const currentUrl = new URL(window.location.href);
        const currentPage = assistantFarmPageKey(currentUrl);
        if (state.assistantPageIndex?.key !== key) {
            let pages = null;
            try {
                const cached = JSON.parse(sessionStorage.getItem(keys.assistantPages) || 'null');
                if (cached?.version === APP.version && cached.key === key && Array.isArray(cached.pages)) {
                    pages = cached.pages;
                }
            } catch (_) {
                // Sem cache, voltar a ler a lista do jogo.
            }
            pages ??= await indexAssistantPages(run, generation, currentPage, currentUrl);
            state.assistantPageIndex = { key, pages };
        }

        const index = state.assistantPageIndex;
        const page = index.pages.find(entry => entry.pageKey === currentPage);
        const mapById = new Map((page?.targets || []).filter(target => target.id && target.mapCoordinates)
            .map(target => [target.id, target]));
        const currentTargets = rankAssistantTargets(readAssistantFarmTargets(), mapById);
        if (page) page.targets = currentTargets.map(({ row, ...target }) => target);
        return [
            ...currentTargets,
            ...index.pages.flatMap(({ pageKey, pageUrl, targets }) => pageKey === currentPage ? [] :
                targets.map(target => ({ ...target, pageKey, pageUrl }))),
        ];
    }

    function saveAssistantPageIndex(index) {
        const { key, pages } = index;
        sessionStorage.setItem(keys.assistantPages, JSON.stringify({ version: APP.version, key, pages }));
    }

    async function indexAssistantPages(run, generation, currentPage, currentUrl) {
        const pages = [];
        const visited = [];
        const mapById = new Map((await fetchBarbarianVillages()).map(village => [String(village.id), village]));
        let url = currentPage === 'page:0' ? currentUrl : new URL(buildFarmUrl(getVillageId(), 'assistant'));
        let documentValue = currentPage === 'page:0' ? document : null;
        const sourceVillage = getVillageId();
        while (url && generation === state.farmGeneration && automationCanRun()) {
            const pageKey = assistantFarmPageKey(url);
            if (!documentValue) {
                const page = await requestBackgroundPage(url.href, APP.requestTimeoutMs);
                const responseUrl = new URL(page.url, url);
                documentValue = new DOMParser().parseFromString(page.text, 'text/html');
                const group = responseUrl.searchParams.get('group');
                const village = responseUrl.searchParams.get('village');
                if (responseUrl.origin !== currentUrl.origin || responseUrl.pathname !== currentUrl.pathname ||
                    responseUrl.searchParams.get('screen') !== 'am_farm' || village !== sourceVillage ||
                    (group !== null && group !== run.round.groupId) || assistantFarmPageKey(responseUrl) !== pageKey ||
                    !documentValue.querySelector('#plunder_list,#am_widget_Farm,#farm_commands')) {
                    throw new Error('Não foi possível confirmar a ordem por distância nas páginas do Assistente de Saque.');
                }
                url = responseUrl;
            }
            url.searchParams.delete(workerUrlParameter);
            const targets = rankAssistantTargets(readAssistantFarmTargets(documentValue, url.href), mapById)
                .map(({ row, ...target }) => target);
            pages.push({ pageKey, pageUrl: url.href, targets });
            visited.push(pageKey);
            const next = findNextAssistantFarmPage(visited, documentValue, url.href);
            url = next ? new URL(next.url) : null;
            if (url) url.searchParams.set('group', run.round.groupId);
            documentValue = url && assistantFarmPageKey(url) === currentPage ? document : null;
        }
        return pages;
    }

    function rankAssistantTargets(targets, mapById) {
        const origin = getOriginCoordinates();
        return targets.map(target => {
            const village = mapById.get(target.id);
            if (!origin || !village) return target;
            const { x, y } = village;
            return { ...target, x, y, mapCoordinates: true, key: `coord:${x}|${y}`, distance: Math.hypot(x - origin.x, y - origin.y) };
        });
    }

    function mergeAssistantMapTargets(targets, fallbackTargets) {
        const reported = targets.filter(assistantTargetHasReport);
        const reportKeys = new Set(reported.flatMap(target => [farmTargetIdentity(target), target.key]));
        const fallback = fallbackTargets.filter(target => (
            !reportKeys.has(farmTargetIdentity(target)) && !reportKeys.has(target.key)
        ));
        const fallbackKeys = new Set(fallback.flatMap(target => [farmTargetIdentity(target), target.key]));
        return [
            ...targets.filter(target => assistantTargetHasReport(target) ||
                (!fallbackKeys.has(farmTargetIdentity(target)) && !fallbackKeys.has(target.key))),
            ...fallback,
        ];
    }

    function assistantTargetHasReport(target) {
        return Boolean(target.reportId || target.color || target.lootType);
    }

    function describeAssistantFarmStop(data, { nearestSkipped, nearestOccupied }) {
        if (nearestOccupied) return `${describeOccupiedFarmRange(nearestOccupied)} · nova avaliação na próxima ronda.`;
        const status = data?.fallbackTargets.length ? 'Sem mais alvos elegíveis na lista ou no mapa' : 'Sem mais alvos elegíveis';
        return nearestSkipped ? `${status} · ${describeFarmSkip(nearestSkipped)}.` : `${status}.`;
    }

    function findNextAssistantTask(targets, run) {
        const sourceId = getVillageId();
        const activeCounts = getActiveAttackCounts();
        const wallJobs = state.settings.wallBreaker?.enabled ? readWallJobs() : null;
        const fallbackUnits = new Map();
        let nearestSkipped = null;
        let nearestOccupied = null;
        for (const target of [...targets].sort(compareFarmDistance)) {
            if (!Number.isFinite(target.distance) || target.distance <= 0 ||
                farmTargetWasSent(run, target) || String(target.id) === sourceId) continue;
            if (isBeyondOccupiedFarmRange(target, nearestOccupied)) break;
            if (target.distance > getEffectiveFarmRadius()) {
                nearestSkipped ??= { target, reason: 'fora do raio global' };
                break;
            }
            if (wallJobs && wallBreakerReservesTarget(target, wallJobs)) {
                nearestSkipped ??= { target, reason: 'reservada para Partir Muralhas' };
                continue;
            }
            const reasons = [];
            let occupied = null;
            for (const [model, config] of Object.entries(state.settings.models)) {
                if (!config.enabled || (target.withoutReport && !['a', 'b'].includes(model))) continue;
                const reason = getAssistantFarmBlockReason(model, config, target, run, activeCounts);
                if (reason) {
                    reasons.push(reason);
                    continue;
                }
                let units;
                if (target.withoutReport) {
                    if (!fallbackUnits.has(model)) fallbackUnits.set(model, readAssistantFallbackUnits(model));
                    units = fallbackUnits.get(model);
                    if (!Object.values(units).some(amount => amount > 0)) {
                        reasons.push(`modelo ${model.toUpperCase()} sem tropas configuradas`);
                        continue;
                    }
                }
                const commandBlock = getFarmTargetCommandBlock(config, config.sameVillage.enabled ? countAttacksForTarget(target) : 0);
                if (commandBlock) {
                    if (commandBlock.occupied) occupied ??= { target, reason: commandBlock.reason };
                    reasons.push(commandBlock.reason);
                    continue;
                }
                if (target.withoutReport) {
                    return { task: { target, model, units, distance: target.distance }, nearestSkipped, nearestOccupied };
                } else if (target.pageUrl) {
                    if (target.availableModels.includes(model)) {
                        const task = { pageKey: target.pageKey, pageUrl: target.pageUrl, distance: target.distance };
                        return { task, nearestSkipped, nearestOccupied };
                    }
                    reasons.push(`botão ${model.toUpperCase()} indisponível no Assistente`);
                } else {
                    const task = getAssistantFarmTask(target, model);
                    if (task) return { task, nearestSkipped, nearestOccupied };
                    reasons.push(`botão ${model.toUpperCase()} indisponível no Assistente`);
                }
            }
            nearestOccupied ??= occupied;
            nearestSkipped ??= { target, reason: reasons.join(' / ') || 'sem modelo ativo para esta aldeia' };
        }
        return { task: null, nearestSkipped, nearestOccupied };
    }

    function farmTargetIdentity(target) {
        return target.id ? `village:${target.id}` : target.key;
    }

    function farmTargetWasSent(run, target) {
        return Boolean(run.round.targets[target.key] || run.round.targets[farmTargetIdentity(target)]);
    }

    function getFarmModelRefusal(run, target, model) {
        return run.round.refusedModels[farmTargetIdentity(target)]?.[model] ||
            run.round.refusedModels[target.key]?.[model];
    }

    function getAssistantFarmBlockReason(model, config, target, run, activeCounts) {
        if (!config.enabled) return `modelo ${model.toUpperCase()} inativo`;
        const prefix = `modelo ${model.toUpperCase()}, `;
        const refusal = getFarmModelRefusal(run, target, model);
        if (refusal) return `${prefix}${refusal}`;
        if (run.round.exhaustedModels.includes(model)) return `${prefix}tropas insuficientes`;
        if (target.withoutReport) {
            const reason = getRallyFarmFilterReason(config, target, target.distance);
            if (reason) return `${prefix}${reason}`;
        } else {
            if (target.distance > getEffectiveFarmRadius(config.distance.enabled ? config.distance.max : Infinity)) {
                return `${prefix}fora da distância configurada`;
            }
            if (!target.color && !(target.pageUrl && Object.values(config.reports).some(Boolean))) {
                return `${prefix}cor do relatório desconhecida`;
            }
            if (target.color && !config.reports[target.color]) return `${prefix}cor do relatório desativada`;
            if (config.wall.enabled && (!Number.isFinite(target.wall) || target.wall > config.wall.max)) {
                return `${prefix}${Number.isFinite(target.wall) ? 'muralha acima do máximo' : 'nível da muralha desconhecido'}`;
            }
            if (!matchesFarmLoot(config.loot, target, true)) return `${prefix}tipo de saque desativado`;
        }
        if (!modelHasCapacity(model, config, activeCounts)) return `${prefix}máximo de ataques atingido`;
        return '';
    }

    function getFarmTargetCommandBlock(config, count) {
        if (!config.sameVillage.enabled) return null;
        const limit = getSameVillageLimit(config);
        if (!Number.isFinite(count)) return { occupied: false, reason: 'contagem de ataques indisponível' };
        return count >= limit ? { occupied: true, reason: `limite por alvo atingido (${count}/${limit})` } : null;
    }

    async function sendAssistantTask(task, run) {
        const { target, model, units } = task;
        const sourceId = getVillageId();
        const generation = state.farmGeneration;
        const canSend = () => {
            const current = readRunState();
            const currentColor = readAssistantReportColor(target.row);
            return generation === state.farmGeneration && automationCanRun() && state.ownsWorker &&
                sourceId === getVillageId() && isAssistantFarmPage() &&
                isSameFarmRound(current, run) &&
                currentColor === target.color &&
                !farmTargetWasSent(current, target) &&
                isWithinFarmRadius(target, getEffectiveFarmRadius()) &&
                !wallBreakerBlocksFarmSend({ ...target, color: currentColor, reportId: readAssistantRowReportId(target.row) }) &&
                (!state.settings.models[model].sameVillage.enabled ||
                    !getFarmTargetCommandBlock(state.settings.models[model], countAttacksForTarget(target))) &&
                !getAssistantFarmBlockReason(model, state.settings.models[model], {
                    ...target,
                    color: currentColor,
                    lootType: readAssistantLootType(target.row),
                    wall: readAssistantWall(target.row),
                }, current);
        };
        const unitSpeed = await loadWorldUnitSpeed();
        const outcome = await sendAssistantFarmAttack(task, canSend);
        return finishFarmSend(outcome, run, {
            model, sourceId, unitSpeed,
            distance: task.distance,
            minutesPerField: getFarmUnitsTravelSpeed(outcome.units || units),
            targetId: target.id,
            targetKey: target.key,
            targetCoord: Number.isInteger(target.x) && Number.isInteger(target.y) ? `${target.x}|${target.y}` : '',
            color: target.color,
        });
    }

    async function loadFarmTargetCommands() {
        if (state.targetCommands && Date.now() - state.targetCommands.startedAt < APP.activeSyncMs) return;
        const startedAt = Date.now();
        const homeKeys = await getFarmCommandHomeKeys();
        let commands;
        try {
            // Uma ida que termine entre os dois pedidos ainda aparece em pelo menos uma das listas.
            const outgoing = await loadFarmCommandOverview('attack', homeKeys);
            const returning = await loadFarmCommandOverview('return', homeKeys);
            commands = [...outgoing, ...returning];
        } catch (error) {
            const message = getAutomationErrorMessage(error);
            if (!automationCanRun() || isCommandRateLimitMessage(message) || /\(429\)/.test(message)) throw error;
            const round = ensureRunState().round;
            const villages = round.groupId === '0' ? round.villages : (await fetchGroupData('0')).villages;
            if (!villages.length) throw error;
            commands = [];
            for (const id of villages) {
                if (!automationCanRun()) return;
                const page = await requestBackgroundPage(buildActiveCommandsUrl(id, 'command'), APP.requestTimeoutMs);
                const url = new URL(page.url);
                if (url.origin !== window.location.origin || url.searchParams.get('screen') !== 'place' ||
                    url.searchParams.get('village') !== id) throw error;
                const doc = new DOMParser().parseFromString(page.text, 'text/html');
                const snapshot = extractTravellingCommands(doc, homeKeys);
                if (!snapshot.recognized || snapshot.commands.some(command => !command.keys.size)) throw error;
                commands.push(...snapshot.commands);
            }
        }
        const byId = new Map();
        for (const command of commands) {
            if (!command.id) continue;
            const previous = byId.get(command.id);
            if (previous) command.keys.forEach(key => previous.keys.add(key));
            else byId.set(command.id, command);
        }
        state.targetCommands = {
            commands: [...byId.values(), ...commands.filter(command => !command.id)],
            startedAt,
        };
        state.targetCommandsErrorShown = false;
    }

    async function getFarmCommandHomeKeys() {
        if (state.farmCommandHomeKeys) return state.farmCommandHomeKeys;
        const playerId = String(window.game_data?.player?.id || '');
        if (!/^[1-9]\d*$/.test(playerId)) throw new Error('Não foi possível identificar as aldeias de origem dos regressos.');
        const villages = await fetchMapVillages(playerId);
        if (!villages.some(village => String(village.id) === getVillageId())) {
            throw new Error('O mapa não confirmou as aldeias de origem dos regressos.');
        }
        state.farmCommandHomeKeys = new Set(villages.flatMap(({ id, x, y }) => [`village:${id}`, `coord:${x}|${y}`]));
        return state.farmCommandHomeKeys;
    }

    async function loadFarmCommandOverview(type, homeKeys) {
        const url = new URL(buildFarmUrl(getVillageId(), 'rally'));
        url.searchParams.set('screen', 'overview_villages');
        url.searchParams.set('mode', 'commands');
        url.searchParams.set('type', type);
        url.searchParams.set('group', '0');
        url.searchParams.set('page', '-1');
        url.searchParams.delete(workerUrlParameter);
        const page = await requestBackgroundPage(url.href, APP.requestTimeoutMs);
        const responseUrl = new URL(page.url, url.href);
        if (responseUrl.origin !== url.origin || responseUrl.pathname !== url.pathname ||
            responseUrl.searchParams.get('screen') !== 'overview_villages' ||
            responseUrl.searchParams.get('mode') !== 'commands' || responseUrl.searchParams.get('type') !== type ||
            (responseUrl.searchParams.has('group') && responseUrl.searchParams.get('group') !== '0')) {
            throw new Error('O jogo não apresentou a lista de ataques em curso.');
        }
        const doc = new DOMParser().parseFromString(page.text, 'text/html');
        const table = doc.querySelector('#commands_table');
        const empty = /(?:nao (?:ha|existem) (?:comandos|ataques|regressos)|sem (?:comandos|ataques|regressos)|nenhum (?:comando|ataque|regresso)|nenhumas? tropas? (?:a regressar|em regresso)|no (?:commands|attacks|returns|returning troops))/.test(
            normalizeText(doc.querySelector('#content_value')?.textContent)
        );
        if (!table && !empty) throw new Error('Não foi possível ler os ataques em curso no jogo.');

        const commands = [];
        for (const row of table?.rows || []) {
            if (!row.querySelector('td') || !row.querySelector('.quickedit,.timer,[data-endtime],a[href*="screen=info_command"],input[name^="id_"]')) continue;
            if (isFarmSupportCommand(row)) continue;
            if (type !== 'return' && isFarmReturningCommand(row)) continue;
            const command = readFarmTargetCommand(row, homeKeys, type === 'return');
            if (!command.keys.size) throw new Error('Uma linha de comando não revelou a aldeia atacada.');
            commands.push(command);
        }
        return commands;
    }

    function countAttacksForTarget(target) {
        const snapshot = state.targetCommands;
        if (!snapshot) return Infinity;
        const idKey = target.id ? `village:${target.id}` : null;
        const coordKey = Number.isInteger(target.x) && Number.isInteger(target.y) ? `coord:${target.x}|${target.y}` : null;
        return snapshot.commands.filter(({ keys }) => (
            keys.has(target.key) || keys.has(idKey) || keys.has(coordKey)
        )).length;
    }

    function addConfirmedTargetCommand(target) {
        if (!state.targetCommands) return;
        const keys = new Set([target.key || `coord:${target.x}|${target.y}`]);
        if (target.id) keys.add(`village:${target.id}`);
        state.targetCommands.commands.push({ keys });
    }

    async function loadRecentFarmReportTargets(villages, wallJobs = null) {
        const playerId = String(window.game_data?.player?.id || '');
        if (!/^[1-9]\d*$/.test(playerId)) throw new Error('Não foi possível identificar o jogador dos relatórios.');

        const url = new URL(window.location.pathname, window.location.origin);
        url.searchParams.set('screen', 'report');
        url.searchParams.set('mode', 'attack');
        const villageId = getVillageId();
        if (villageId) url.searchParams.set('village', villageId);
        const sitter = new URL(window.location.href).searchParams.get('t');
        if (sitter) url.searchParams.set('t', sitter);

        const { reports, limited } = await loadRecentAttackReportList(url, !wallJobs);
        const scanned = reports.length;
        if (!scanned) return wallJobs ? new Map() : { targets: [], scanned, limited, unresolvedIds: [] };
        const barbariansById = new Map(villages.map(village => [String(village.id), village]));
        const barbarians = new Map(villages.map(village => [
            `${village.x}|${village.y}`, village,
        ]));
        if (!wallJobs) {
            reports.sort((first, second) => {
                const firstDistance = barbarians.get(first.targetHint)?.distance ?? Infinity;
                const secondDistance = barbarians.get(second.targetHint)?.distance ?? Infinity;
                return firstDistance - secondDistance || compareFarmReportRecency(first, second);
            });
        }
        const cacheKey = `${keys.run}.reportDetails.v8.${playerId}`;
        const cache = readFarmReportDetailsCache(cacheKey);
        const targets = new Map();
        const unreadableTargets = new Map();
        let cacheChanged = false;
        let lastDetailError = null;
        let detailFailures = 0;
        let reportWithoutLocationFailed = false;
        let validatedDetails = 0;
        for (const report of reports) {
            if (!automationCanRun()) break;
            if (wallJobs) {
                if (!wallJobs.size) break;
                if (report.targetHint && !wallJobs.has(report.targetHint) && !isScoutingReportColor(report.color)) continue;
                if (report.targetHint && wallJobs.has(report.targetHint)) {
                    if (!wallReportMatchesBaseline(report.id, wallJobs.get(report.targetHint))) continue;
                } else if (!Array.from(wallJobs.values()).some(job => wallReportMatchesBaseline(report.id, job))) continue;
            } else if (report.targetHint && !isScoutingReportColor(report.color)) {
                const known = targets.get(report.targetHint)?.reportId;
                const unreadable = unreadableTargets.get(report.targetHint);
                if ((known && !isNewerWallReport(report.id, known)) ||
                    (unreadable && !isNewerWallReport(report.id, unreadable))) continue;
            }

            let detail = cache.get(report.id);
            if (detail === undefined) {
                try {
                    const page = await requestBackgroundPage(report.url, APP.requestTimeoutMs);
                    const detailUrl = new URL(page.url, url);
                    if (detailUrl.origin !== url.origin || detailUrl.pathname !== url.pathname ||
                        detailUrl.searchParams.get('screen') !== 'report' || detailUrl.searchParams.get('view') !== report.id) {
                        throw new Error('O jogo não devolveu o relatório de ataque esperado.');
                    }
                    detail = parseFarmAttackReport(new DOMParser().parseFromString(page.text, 'text/html'), detailUrl, playerId);
                } catch (error) {
                    const message = getAutomationErrorMessage(error);
                    if (state.captchaPaused || !automationCanRun() || isCommandRateLimitMessage(message) || /\(429\)/.test(message)) throw error;
                    lastDetailError = error;
                    detailFailures += 1;
                    if (!wallJobs && barbarians.has(report.targetHint)) markUnreadableFarmReport(unreadableTargets, report);
                    else if (!report.targetHint) reportWithoutLocationFailed = true;
                    continue;
                }
                cache.set(report.id, detail);
                cacheChanged = true;
            }
            if (!detail) {
                if (!wallJobs && barbarians.has(report.targetHint)) markUnreadableFarmReport(unreadableTargets, report);
                continue;
            }
            validatedDetails += 1;
            const village = barbariansById.get(detail.villageId);
            if (!village || (Number.isInteger(detail.x) && (detail.x !== village.x || detail.y !== village.y))) continue;
            const coord = `${village.x}|${village.y}`;
            if (!wallJobs && targets.has(coord) && !isNewerWallReport(report.id, targets.get(coord).reportId)) continue;
            const target = {
                ...village,
                key: `coord:${coord}`,
                barbarian: true,
                color: resolveFarmReportColor(report.color, detail),
                lootType: detail.lootType === 'scouting' ? 'scouting' : report.lootMarker || detail.lootType || report.lootType,
                wall: wallJobs ? detail.scoutWall : detail.wall,
                scoutWall: detail.scoutWall,
                wallDamage: detail.wallDamage,
                sourceId: detail.sourceId,
                sourceCoord: detail.sourceCoord,
                soloScout: detail.soloScout,
                troopsRead: detail.troopsRead,
                siegeReport: detail.siegeReport,
                allTroopsLost: detail.allTroopsLost,
                reportId: report.id,
            };
            if (wallJobs) {
                const job = wallJobs.get(coord);
                if (!job || !wallReportMatchesBaseline(report.id, job) || !isWallReportFromOrigin(target, job)) continue;
                if (job.stage === 'sieging' ? !target.siegeReport : !isWallScoutReport(target)) continue;
                if (job.stage === 'blocked' && (target.allTroopsLost || !Number.isInteger(target.wall))) continue;
                targets.set(String(village.id), target);
                wallJobs.delete(coord);
            } else {
                targets.set(coord, target);
            }
        }
        if (cacheChanged) {
            // Conservar os relatórios mais recentes evita voltar a ler páginas completas na ronda seguinte.
            const entries = Array.from(cache.entries()).sort(([first], [second]) => Number(second) - Number(first));
            try {
                localStorage.setItem(cacheKey, JSON.stringify(entries.slice(0, APP.reportDetailsCacheLimit)));
            } catch (_) {
                // A ronda ainda pode usar a leitura atual sem uma cache persistente.
            }
        }
        if (detailFailures) {
            console.warn(`[${APP.shortName}] ${detailFailures} relatório(s) recente(s) indisponível(is).`, lastDetailError);
            if (wallJobs && !validatedDetails) throw new Error('Não foi possível ler os detalhes dos relatórios recentes.');
        }
        if (wallJobs) return targets;
        const unresolvedIds = [];
        for (const [coord, id] of unreadableTargets) {
            const resolved = targets.get(coord);
            if (resolved && isNewerWallReport(resolved.reportId, id)) continue;
            targets.delete(coord);
            unresolvedIds.push(barbarians.get(coord).id);
        }
        return {
            targets: Array.from(targets.values()),
            scanned,
            limited: limited || reportWithoutLocationFailed,
            unresolvedIds,
        };
    }

    function markUnreadableFarmReport(unreadableTargets, report) {
        const previous = unreadableTargets.get(report.targetHint);
        if (!previous || isNewerWallReport(report.id, previous)) unreadableTargets.set(report.targetHint, report.id);
    }

    function wallReportMatchesBaseline(id, job) {
        const recheckSameReport = job.stage === 'blocked' && job.wall == null && id === job.afterReportId;
        return recheckSameReport || isNewerWallReport(id, job.afterReportId);
    }

    function readFarmReportDetailsCache(cacheKey) {
        try {
            return new Map(JSON.parse(localStorage.getItem(cacheKey) || '[]'));
        } catch (_) {
            return new Map();
        }
    }

    async function loadRecentAttackReportList(firstUrl, mapFirst = false) {
        const reports = new Map();
        const visitedPages = new Set();
        const pending = [firstUrl];
        const pageLimit = mapFirst ? APP.mapReportPageLimit : APP.reportPageLimit;
        const scanLimit = mapFirst ? APP.mapReportScanLimit : APP.reportScanLimit;
        let limited = false;
        let incomplete = false;
        for (let pageIndex = 0; pageIndex < pageLimit && pending.length && automationCanRun(); pageIndex += 1) {
            const url = pending.shift();
            const folderKey = reportFolderKey(url);
            let currentUrl;
            let content;
            try {
                const page = await requestBackgroundPage(url.href, APP.requestTimeoutMs);
                const doc = new DOMParser().parseFromString(page.text, 'text/html');
                currentUrl = new URL(page.url, url);
                content = doc.querySelector('#content_value');
                const currentMode = currentUrl.searchParams.get('mode') || url.searchParams.get('mode') || 'attack';
                if (!content || currentUrl.origin !== firstUrl.origin || currentUrl.pathname !== firstUrl.pathname ||
                    currentUrl.searchParams.get('screen') !== 'report' || currentUrl.searchParams.has('view') ||
                    ['action', 'ajax', 'ajaxaction'].some(name => currentUrl.searchParams.has(name)) ||
                    reportFolderKey(currentUrl) !== folderKey || (!folderKey && currentMode !== 'attack') ||
                    (folderKey && !['all', 'attack', 'folder'].includes(currentMode))) {
                    throw new Error('A lista de relatórios de ataques está indisponível.');
                }
                const error = extractGamePageError(doc);
                if (error) throw new Error(error);
                if (pageIndex === 0) {
                    const folder = findLootAssistantReportFolder(doc, currentUrl);
                    if (folder) pending.push(folder);
                }
            } catch (error) {
                const message = getAutomationErrorMessage(error);
                if (!folderKey || state.captchaPaused || !automationCanRun() ||
                    isCommandRateLimitMessage(message) || /\(429\)/.test(message)) throw error;
                incomplete = true;
                console.warn(`[${APP.shortName}] A pasta do Assistente de Saque não pôde ser lida.`, error);
                continue;
            }
            const pageKey = reportPageKey(currentUrl);
            if (visitedPages.has(pageKey)) continue;
            visitedPages.add(pageKey);

            for (const link of content.querySelectorAll('a[href*="view="]')) {
                const detailUrl = getFarmReportUrl(link, currentUrl);
                const id = detailUrl?.searchParams.get('view');
                if (!id || !/^\d+$/.test(id)) continue;
                const previous = reports.get(id);
                if (!folderKey && previous?.color && previous.lootMarker && previous.targetHint) continue;
                if (!previous && reports.size >= scanLimit) {
                    limited = true;
                    break;
                }
                const row = link.closest('tr') || link;
                const subject = link.querySelector('.quickedit-label')?.textContent || link.textContent;
                const coordinates = [...String(subject).matchAll(/[(]\s*(\d{1,3})\s*[|]\s*(\d{1,3})\s*[)]/g)];
                const between = coordinates.length === 2
                    ? subject.slice(coordinates[0].index + coordinates[0][0].length, coordinates[1].index)
                    : '';
                let targetHint = null;
                if (/(?:\bataca\b|\batacou\b|\bespia\b|\bespiou\b|\bexplora\b|\bexplorou\b|\battacks\b|\battacked\b|\bscouts\b|\bscouted\b|\bgreift\b|\battaque\b|→|->)/i.test(between)) {
                    targetHint = `${Number(coordinates[1][1])}|${Number(coordinates[1][2])}`;
                } else if (folderKey && coordinates.length === 1) {
                    targetHint = `${Number(coordinates[0][1])}|${Number(coordinates[0][2])}`;
                }
                const color = readFarmReportColor(row);
                const lootMarker = readFarmLootMarker(row);
                const lootType = lootMarker || readFarmLootTable(row);
                const preferFolderColor = folderKey && isScoutingReportColor(color) &&
                    ['green', 'yellow'].includes(previous?.color);
                reports.set(id, {
                    id,
                    url: previous?.url || detailUrl.href,
                    targetHint: previous?.targetHint || targetHint,
                    color: preferFolderColor ? color : previous?.color || color,
                    lootMarker: (folderKey && lootMarker) || previous?.lootMarker || lootMarker,
                    lootType: (folderKey && lootType) || previous?.lootType || lootType,
                });
            }
            if (limited) break;
            const next = findNextAttackReportPage(content, currentUrl, visitedPages);
            if (next) pending.push(next);
            if (pending.length && (reports.size >= scanLimit || pageIndex + 1 >= pageLimit)) {
                limited = true;
                break;
            }
        }
        const entries = Array.from(reports.values());
        // A primeira ocorrência validada de cada aldeia tem de ser a mais recente.
        entries.sort(compareFarmReportRecency);
        return { reports: entries, limited: limited || incomplete };
    }

    function compareFarmReportRecency(a, b) {
        const first = BigInt(a.id);
        const second = BigInt(b.id);
        return first < second ? 1 : first > second ? -1 : 0;
    }

    function findLootAssistantReportFolder(doc, base) {
        for (const link of doc.querySelectorAll('a[href*="folder="], a[href*="folder_id="]')) {
            const labels = [link.textContent, link.getAttribute('title'), link.getAttribute('aria-label')];
            const folderName = /^(?:assistente d[eo] (?:saque|farm|pilhagem)|(?:loot|farm) assistant)(?:\s*(?:\(\d+\)|\d+))?\s*:?$/;
            if (!labels.some(value => folderName.test(normalizeText(value)))) continue;
            const url = getFarmReportUrl(link, base);
            if (!url || !reportFolderKey(url) || url.searchParams.has('view') ||
                !['all', 'attack', 'folder'].includes(url.searchParams.get('mode') || 'attack')) continue;
            return url;
        }
        return null;
    }

    function reportFolderKey(url) {
        for (const name of ['folder_id', 'folder']) {
            const value = url.searchParams.get(name);
            if (/^[1-9]\d*$/.test(value || '')) return value;
        }
        return '';
    }

    function getFarmReportUrl(link, base) {
        try {
            const href = link.getAttribute('href');
            if (!href) return null;
            const url = new URL(href, base);
            const screen = url.searchParams.get('screen');
            if (url.origin !== base.origin || url.pathname !== base.pathname || (screen && screen !== 'report')) return null;
            if (!screen && !['view', 'page', 'from', 'offset', 'folder_id', 'folder'].some(name => url.searchParams.has(name))) return null;
            if (['action', 'ajax', 'ajaxaction'].some(name => url.searchParams.has(name))) return null;
            url.searchParams.set('screen', 'report');
            for (const name of ['village', 't']) {
                const value = base.searchParams.get(name);
                if (value && !url.searchParams.has(name)) url.searchParams.set(name, value);
            }
            url.hash = '';
            return url;
        } catch (_) {
            return null;
        }
    }

    function reportPageKey(url) {
        return [reportFolderKey(url), ...['page', 'from', 'offset'].map(name => Number(url.searchParams.get(name) || 0))].join(':');
    }

    function findNextAttackReportPage(content, currentUrl, visitedPages) {
        const nextPages = [];
        for (const link of content.querySelectorAll('a[href*="page="], a[href*="from="], a[href*="offset="]')) {
            const url = getFarmReportUrl(link, currentUrl);
            if (!url || url.searchParams.has('view')) continue;
            const folderKey = reportFolderKey(currentUrl);
            if (folderKey && !url.searchParams.has('folder') && !url.searchParams.has('folder_id')) {
                const name = currentUrl.searchParams.get('folder_id') === folderKey ? 'folder_id' : 'folder';
                url.searchParams.set(name, folderKey);
            }
            if (reportFolderKey(url) !== folderKey) continue;
            const mode = currentUrl.searchParams.get('mode') || (folderKey ? '' : 'attack');
            if (url.searchParams.has('mode') && (mode ? url.searchParams.get('mode') !== mode
                : !['all', 'attack', 'folder'].includes(url.searchParams.get('mode')))) continue;
            if (mode) url.searchParams.set('mode', mode);

            const parameter = ['page', 'from', 'offset'].find(name => url.searchParams.has(name));
            const rawPosition = url.searchParams.get(parameter);
            if (!/^\d+$/.test(rawPosition || '')) continue;
            const position = Number(rawPosition);
            if (position <= Number(currentUrl.searchParams.get(parameter) || 0)) continue;
            if (visitedPages.has(reportPageKey(url))) continue;
            nextPages.push({ url, position });
        }
        const next = nextPages.sort((first, second) => first.position - second.position)[0]?.url;
        return next || null;
    }

    function parseFarmAttackReport(doc, base, playerId) {
        const error = extractGamePageError(doc);
        if (error) throw new Error(error);
        const content = doc.querySelector('#content_value') || doc.body;
        const attacker = doc.querySelector('#attack_info_att') || findFarmReportSide(content, 'attacker');
        const defender = doc.querySelector('#attack_info_def') || findFarmReportSide(content, 'defender');
        const playerLink = 'a[href*="screen=info_player"][href*="id="]';
        if (!attacker || !defender || attacker === defender) return null;
        const attackerId = getFarmReportLinkId(attacker.querySelector(playerLink), base);
        if (attackerId !== playerId || Array.from(defender.querySelectorAll(playerLink)).some(link => (
            getFarmReportLinkId(link, base) !== '0'
        ))) return null;

        const village = defender.querySelector('a[href*="screen=info_village"][href*="id="]');
        const villageId = getFarmReportLinkId(village, base);
        if (!villageId || villageId === '0') return null;
        const coords = getCoordinates(village?.textContent) ||
            getCoordinates(village?.parentElement?.textContent) ||
            getCoordinates(village?.closest('tr')?.textContent);

        const results = doc.querySelector('#attack_results,#attack_loot,#attack_haul,#attack_spoils');
        const troops = readFarmReportAttackerTroops(attacker, doc.querySelector('#attack_info_att_units'));
        const source = attacker.querySelector('a[href*="screen=info_village"]');
        const origin = getCoordinates(source?.textContent) || getCoordinates(source?.closest('tr')?.textContent) ||
            getCoordinates(attacker.textContent);
        const scoutWall = readFarmReportWall(doc);
        const wallDamage = readFarmReportWall(doc, true);
        const explicitColor = normalizeReportColor(content?.getAttribute('data-report-color'));
        const reportedColor = explicitColor || readFarmReportColor(content);
        return {
            ...coords,
            villageId,
            sourceId: getFarmReportLinkId(source, base),
            sourceCoord: origin ? `${origin.x}|${origin.y}` : '',
            soloScout: troops.scoutOnly && troops.sent === 1,
            troopsRead: troops.read,
            siegeReport: troops.siege,
            allTroopsLost: troops.sent > 0 && troops.lost === troops.sent,
            explicitColor,
            reportedColor,
            color: troops.scoutOnly
                ? (inferFarmReportColor(troops) || mapScoutingReportColor(reportedColor))
                : (reportedColor || inferFarmReportColor(troops)),
            lootType: troops.scoutOnly ? 'scouting' : (
                readFarmLootMarker(results) || readFarmLootMarker(content) || readFarmLootTable(results) || readFarmLootTable(content)
            ),
            wall: scoutWall ?? wallDamage,
            scoutWall,
            wallDamage: troops.siege ? wallDamage : null,
        };
    }

    function findFarmReportSide(content, role) {
        const attackerLabel = /^(?:atacante|attacker|angreifer|attaquant)\s*:?$/;
        const defenderLabel = /^(?:defensor|defender|verteidiger|defenseur)\s*:?$/;
        const isAttacker = role === 'attacker';
        const ownLabel = isAttacker ? attackerLabel : defenderLabel;
        const otherLabel = isAttacker ? defenderLabel : attackerLabel;
        for (const label of content?.querySelectorAll('th,td:first-child') || []) {
            if (!ownLabel.test(normalizeText(label.textContent))) continue;
            const table = label.closest('table');
            if (table?.querySelector('a[href*="screen=info_village"][href*="id="]') &&
                !Array.from(table.querySelectorAll('th,td:first-child')).some(cell => otherLabel.test(normalizeText(cell.textContent)))) {
                return table;
            }
        }
        return null;
    }

    function getFarmReportLinkId(link, base) {
        if (!link) return null;
        try {
            const url = new URL(link.getAttribute('href'), base);
            const id = url.searchParams.get('id');
            return url.origin === base.origin && /^\d+$/.test(id || '') ? id : null;
        } catch (_) {
            return null;
        }
    }

    function readFarmReportColor(root) {
        const color = normalizeReportColor(root?.getAttribute('data-report-color'));
        if (color) return color;
        const markers = Array.from(root?.querySelectorAll(REPORT_MARKERS) || []);
        const colors = new Set(markers.map(readReportMarkerColor).filter(Boolean));
        if (colors.size === 1) return colors.values().next().value;
        if (colors.size === 2 && colors.has('red')) {
            if (colors.has('blue')) return 'redBlue';
            if (colors.has('yellow')) return 'redYellow';
        }
        const scoutingLabel = /\b(?:espionagem|scouting|spying)\b/;
        return colors.size === 0 && markers.some(marker => (
            scoutingLabel.test(normalizeText(marker.getAttribute('title') || marker.getAttribute('alt')))
        )) ? 'blue' : null;
    }

    function readExplicitReportColor(element) {
        return normalizeReportColor(element?.getAttribute('data-report-color')) ||
            normalizeReportColor(element?.getAttribute('data-color')) ||
            normalizeReportColor(element?.getAttribute('data-status-color'));
    }

    function readReportMarkerColor(marker) {
        return readExplicitReportColor(marker) ||
            normalizeReportColor(marker.getAttribute('src')) ||
            normalizeReportColor(marker.getAttribute('style')) ||
            normalizeReportColor(marker.getAttribute('class')) ||
            normalizeReportColor(marker.getAttribute('title')) ||
            normalizeReportColor(marker.getAttribute('alt'));
    }

    function isScoutingReportColor(color) {
        return color === 'blue' || color === 'redBlue';
    }

    function resolveFarmReportColor(listColor, detail) {
        if (isScoutingReportColor(listColor) || listColor === 'red' || listColor === 'redYellow') return listColor;
        if (isScoutingReportColor(detail.explicitColor)) return detail.explicitColor;
        if (detail.lootType !== 'scouting') return listColor || detail.color;
        if (isScoutingReportColor(detail.reportedColor) || detail.reportedColor === 'red') return detail.reportedColor;
        return detail.color || mapScoutingReportColor(listColor);
    }

    function readFarmReportAttackerTroops(attacker, unitTable) {
        const empty = { sent: null, lost: null, read: false, scoutOnly: false, siege: false };
        const table = unitTable || attacker.querySelector('#attack_info_att_units') ||
            Array.from(attacker.querySelectorAll('table')).find(candidate => (
                candidate.querySelector('img[src*="unit_"]') &&
                !Array.from(candidate.querySelectorAll('table')).some(nested => nested.querySelector('img[src*="unit_"]'))
            ));
        if (!table) return empty;
        const rows = Array.from(table.rows || table.querySelectorAll('tr'));
        const unitHeader = rows.find(row => row.querySelector('img[src*="unit_"]')) ||
            rows.find(row => row.querySelector('th[data-unit],th [data-unit]'));
        const unitKeys = Array.from(unitHeader?.cells || [], cell => {
            const item = cell.querySelector('img[src*="unit_"],[data-unit]');
            const name = cell.getAttribute('data-unit') || item?.getAttribute('data-unit') ||
                item?.getAttribute('src')?.match(/unit_([a-z]+)(?:[._/]|$)/i)?.[1];
            return name?.toLowerCase().replace(/^unit_/, '');
        }).filter(Boolean);
        const troops = { ...empty };
        for (const row of rows) {
            if (row === unitHeader || row.querySelector('img[src*="unit_"]')) continue;
            const [label, ...cells] = Array.from(row.cells);
            const heading = normalizeText(label?.textContent);
            if (!cells.length || cells.some(cell => !/^\d[\d.\s]*$/.test(cell.textContent.trim()))) continue;
            const counts = cells.map(cell => Number(cell.textContent.replace(/[.\s]/g, '')));
            const total = counts.reduce((sum, amount) => sum + amount, 0);
            if (/^(?:quantidade|tropas|unidades|numero|quantity|amount|anzahl|nombre)\b/.test(heading)) {
                troops.sent = total;
                troops.read = unitKeys.length === counts.length;
                troops.scoutOnly = total > 0 && troops.read && counts.every((amount, index) => amount === 0 || unitKeys[index] === 'spy');
                troops.siege = troops.read && counts.some((amount, index) => amount >= 5 && ['ram', 'catapult'].includes(unitKeys[index]));
            }
            if (/^(?:baixas|perdas|losses|verluste|pertes)\b/.test(heading)) troops.lost = total;
        }
        return troops;
    }

    function inferFarmReportColor({ sent, lost, scoutOnly }) {
        if (!(sent > 0) || lost === null || lost > sent) return null;
        if (scoutOnly && lost < sent) return lost === 0 ? 'blue' : 'redBlue';
        return lost === 0 ? 'green' : lost === sent ? 'red' : 'yellow';
    }

    function mapScoutingReportColor(color) {
        if (color === 'green') return 'blue';
        if (color === 'yellow' || color === 'redYellow') return 'redBlue';
        return color;
    }

    function readFarmLootTable(root, assistant = false) {
        const amounts = new Set();
        const capacities = new Set();
        const rows = Array.from(root?.querySelectorAll('tr') || []);
        if (!assistant && root?.tagName === 'TR') {
            rows.unshift(root);
        }
        for (const row of rows) {
            const [heading, ...cells] = Array.from(row.cells);
            const label = normalizeText(heading?.textContent);
            const texts = cells.map(cell => cell.textContent.trim()).filter(Boolean);
            const capacityRow = !assistant && /^(?:capacidade (?:de saque|de pilhagem|de carga|de transporte)|(?:loot|haul|carry|carrying) capacity)\b/.test(label);
            if (!capacityRow && !/^(?:(?:recursos|bens) (?:saqueados|pilhados)|despojos|saque|pilhagem|booty|haul|beute|butin)\b/.test(label)) continue;
            const looted = assistant || capacityRow ? null : readFarmLootResources(row);
            const ratio = texts.map(value => readFarmLootRatio(value, looted)).find(Boolean);
            if (ratio) return ratio;
            if (assistant) continue;

            const combined = readFarmLootRatio(texts.join(' '), looted);
            const annotated = [...row.querySelectorAll('[title],[data-title],[data-loot],[data-haul]')].flatMap(element => (
                ['title', 'data-title', 'data-loot', 'data-haul'].map(name => readFarmLootRatio(element.getAttribute(name) || ''))
            )).find(Boolean);
            if (combined || annotated) return combined || annotated;

            const amount = texts.length === 1 ? readFarmLootInteger(texts[0]) : null;
            if (capacityRow) {
                if (amount > 0) capacities.add(amount);
            } else {
                const total = looted ?? amount;
                if (total !== null) amounts.add(total);
            }
        }
        if (amounts.size === 1 && capacities.size === 1) {
            const [amount] = amounts;
            const [capacity] = capacities;
            if (amount <= capacity) return amount === capacity ? 'full' : 'partial';
        }
        return null;
    }

    function readFarmLootRatio(value, looted = null) {
        const match = value.match(/(?<![\d.])(\d{1,3}(?:[.\u00a0\u202f ]\d{3})+|\d+)\s*(?:\/|\bde\b|\bof\b)\s*(\d{1,3}(?:[.\u00a0\u202f ]\d{3})+|\d+)(?![\d.])/i);
        if (!match) return null;
        const capacity = readFarmLootInteger(match[2]);
        const amount = looted === null ? readFarmLootInteger(match[1]) : looted;
        if (!(capacity > 0) || amount === null || amount > capacity) return null;
        return amount === capacity ? 'full' : 'partial';
    }

    function readFarmLootInteger(value) {
        const number = value?.trim() || '';
        return /^(?:\d+|\d{1,3}(?:[.\u00a0\u202f ]\d{3})+)$/.test(number)
            ? Number(number.replace(/[.\s]/g, '')) : null;
    }

    function readFarmLootResources(row) {
        const amounts = [];
        for (const resource of ['wood', 'stone', 'iron']) {
            const marker = row.querySelector(`.icon.header.${resource},.res.${resource},img[src*="/${resource}."]`);
            const ownAmount = readFarmLootInteger(marker?.textContent);
            const nextAmount = marker?.nextSibling?.nodeType === 3 ? readFarmLootInteger(marker.nextSibling.textContent) : null;
            const amount = ownAmount ?? nextAmount ?? readFarmLootInteger(marker?.parentElement?.textContent);
            if (amount === null) return null;
            amounts.push(amount);
        }
        return amounts.reduce((total, amount) => total + amount, 0);
    }

    function readFarmLootMarker(root) {
        if (!root) return null;
        const icons = ['src', 'style', 'data-src', 'class'];
        const iconSelector = icons.map(name => `[${name}*="max_loot"]`).join(',');
        for (const element of [root, ...root.querySelectorAll(iconSelector)]) {
            for (const name of icons) {
                const flag = element.getAttribute(name)?.match(/(?:^|[^\w])max_loot[\/_-](0|1)(?!\d)/i);
                if (flag) return flag[1] === '1' ? 'full' : 'partial';
            }
        }

        const types = ['data-loot-type', 'data-loot', 'data-haul'];
        const labels = ['title', 'alt', 'aria-label', 'data-title'];
        const descriptions = [...labels, ...types];
        const selector = ['data-max-loot', ...descriptions].map(name => `[${name}]`).join(',');
        for (const element of [root, ...root.querySelectorAll(selector)]) {
            const maximum = normalizeText(element.getAttribute('data-max-loot'));
            if (/^(?:1|true)$/.test(maximum)) return 'full';
            if (/^(?:0|false)$/.test(maximum)) return 'partial';
            for (const name of types) {
                const type = normalizeText(element.getAttribute(name));
                if (/^(?:full|total|complet[oa]|chei[oa])$/.test(type)) return 'full';
                if (/^(?:partial|parcial)$/.test(type)) return 'partial';
            }
            for (const name of descriptions) {
                const label = normalizeText(element.getAttribute(name));
                if (/\b(?:(?:saque|pilhagem|carga) (?:total|complet[oa]|chei[oa]|maxim[oa])|(?:full|complete|max(?:imum)?) (?:loot|haul|plunder)|(?:loot|haul|plunder) (?:full|complete))\b/.test(label)) return 'full';
                if (/\b(?:(?:saque|pilhagem|carga) parcial|partial (?:loot|haul|plunder)|(?:loot|haul|plunder) partial)\b/.test(label)) return 'partial';
            }
        }
        return null;
    }

    function readFarmReportWall(doc, damageOnly = false) {
        const scoutingSections = '#attack_spy,#attack_spy_buildings,#attack_spy_building,#spy_buildings,[id^="attack_spy_buildings"]';
        const selector = damageOnly ? '#attack_results tr' : scoutingSections.split(',').map(section => `${section} tr`).join(',');
        for (const row of doc.querySelectorAll(selector)) {
            const label = normalizeText(row.cells[0]?.textContent);
            if (!/^(?:muralha|wall|muro)\b/.test(label) &&
                !row.querySelector('img[src*="/wall."],[data-building="wall"],.icon.building.wall')) continue;
            const value = normalizeText(row.cells[1]?.textContent || row.textContent);
            const level = value.match(/(?:\b(?:para|to|auf)\s+|[→>]\s*)(?:(?:o\s+)?(?:nivel|level|stufe)\s+)?(\d{1,2})\b/) ||
                (!damageOnly && value.match(/^(?:(?:nivel|level|stufe|muralha|wall|muro)\s*[:=]?\s*)?(\d{1,2})$/));
            if (level && Number(level[1]) <= 20) return Number(level[1]);
            if (damageOnly && /^(?:(?:a |the )?(?:muralha|wall)\s+)?(?:(?:foi|was)\s+)?(?:(?:totalmente|completely)\s+)?(?:destruida|destruido|destroyed|zerstort|detruit)[.!]?$/.test(value)) return 0;
        }
        if (!damageOnly) {
            const sections = Array.from(doc.querySelectorAll(scoutingSections));
            const content = doc.querySelector('#content_value');
            for (const row of content?.querySelectorAll('tr') || []) {
                if (!/^(?:edificios|construcoes|buildings|gebaude|batiments)\s*:?$/.test(normalizeText(row.cells[0]?.textContent))) continue;
                sections.push(...Array.from(row.cells).slice(1));
            }
            for (const section of sections) {
                const cells = [section, ...section.querySelectorAll('td,li,[data-wall-level],[data-building="wall"]')];
                for (const cell of cells) {
                    if (cell.querySelector('td,li')) continue;
                    const marked = cell.getAttribute('data-wall-level') ?? (cell.getAttribute('data-building') === 'wall' ? cell.getAttribute('data-level') : null);
                    if (/^(?:[0-9]|1\d|20)$/.test(marked || '')) return Number(marked);
                    const text = normalizeText(cell.textContent);
                    const level = text.match(/\b(?:muralha|wall|muro)\s*[:=]?\s*(?:\(\s*)?(?:(?:nivel|level|stufe)\s*:?[\s]*)?(0|[1-9]|1\d|20)(?![\d.,|])/);
                    if (level) return Number(level[1]);
                }
                for (const row of section.querySelectorAll('tr')) {
                    if (!/^(?:muralha|wall|muro)\s*:?$/.test(normalizeText(row.cells[0]?.textContent))) continue;
                    const value = normalizeText(row.cells[1]?.textContent);
                    const level = value.match(/^(?:(?:nivel|level|stufe)\s*:?\s*)?(0|[1-9]|1\d|20)$/);
                    if (level) return Number(level[1]);
                }
            }
        }
        return null;
    }

    function hasAssistantFarmInterface() {
        const page = assistantUrl(window.location.href);
        return Boolean(document.querySelector('#plunder_list,#am_widget_Farm,#farm_commands') ||
            (page?.searchParams.get('screen') === 'am_farm' && typeof window.Accountmanager?.farm?.sendUnits === 'function'));
    }

    function getAssistantFarmAccessState() {
        if (document.querySelector('#plunder_list,#farm_commands')) return true;
        const page = new URL(window.location.href);
        const visibleError = page.searchParams.get('screen') === 'am_farm'
            ? normalizeText(document.querySelector('#content_value,#contentContainer')?.textContent)
            : '';
        if (/(?:assistente de (?:saque|farm)|farm assistant|gestor de conta|account manager).{0,140}(?:nao (?:esta )?ativ|inativ|expir|indisponivel|not active|disabled|expired|required)/.test(visibleError) ||
            /(?:ativar|adquirir|comprar|enable|activate).{0,100}(?:assistente de (?:saque|farm)|farm assistant|gestor de conta|account manager)/.test(visibleError)) {
            return false;
        }
        if (hasAssistantFarmInterface()) return true;
        if (/(?:nenhum(?:a)? (?:alvo|aldeia|relatorio)|sem (?:alvos|relatorios)|no (?:targets|reports)|no villages)/.test(visibleError)) return true;
        const features = window.game_data?.features;
        if (!features || typeof features !== 'object') return null;
        let accountManager = null;
        for (const [name, value] of Object.entries(features)) {
            const feature = name.toLowerCase().replace(/[^a-z]/g, '');
            const flag = String(value?.active ?? value?.enabled ?? value).trim().toLowerCase();
            const active = ['true', '1', 'active', 'enabled'].includes(flag) ? true :
                ['false', '0', 'inactive', 'disabled'].includes(flag) ? false : null;
            if (active === null) continue;
            if (['farmassistant', 'farmassistent', 'farmmanager'].includes(feature)) return active;
            if (['accountmanager', 'accountmanagement'].includes(feature)) accountManager = active;
        }
        return accountManager;
    }

    function readAssistantFarmTargets(documentValue = document, pageUrl = window.location.href) {
        const list = documentValue.querySelector('#plunder_list') || documentValue.querySelector('#am_widget_Farm');
        if (!list) return [];
        const origin = getOriginCoordinates();
        return Array.from(list.querySelectorAll('tr')).flatMap(row => {
            const button = row.querySelector('a.farm_icon_a,a.farm_icon_b,a.farm_icon_c');
            if (!button) return [];
            const link = row.querySelector('a[href*="screen=info_village"],a[href*="target="]');
            const linkUrl = assistantUrl(link?.getAttribute('href'), pageUrl);
            const id = assistantId(row.id?.match(/^village_(\d+)/)?.[1]) ||
                assistantId(linkUrl?.searchParams.get('target')) ||
                assistantId(linkUrl?.searchParams.get('id')) ||
                assistantId(readAssistantNativeArguments(button)?.target);
            const coords = getCoordinates(link?.textContent) || getCoordinates(row.textContent);
            if (!id && !coords) return [];
            const distance = origin && coords ? Math.hypot(coords.x - origin.x, coords.y - origin.y) : Infinity;
            return [{
                id,
                ...coords,
                key: coords ? `coord:${coords.x}|${coords.y}` : `village:${id}`,
                row,
                color: readAssistantReportColor(row),
                reportId: readAssistantRowReportId(row, pageUrl),
                lootType: readAssistantLootType(row),
                wall: readAssistantWall(row),
                distance,
                availableModels: ['a', 'b', 'c'].filter(model => Boolean(getAssistantModelButton(row, model))),
            }];
        });
    }

    function assistantId(value) {
        const id = String(value ?? '');
        return /^[1-9]\d*$/.test(id) ? id : '';
    }

    function readAssistantRowReportId(row, pageUrl = window.location.href) {
        const link = row.querySelector('a[href*="screen=report"][href*="view="]');
        return assistantUrl(link?.getAttribute('href'), pageUrl)?.searchParams.get('view') || '';
    }

    function assistantUrl(value, base = window.location.href) {
        if (!value) return null;
        try {
            const url = new URL(value, base);
            return url.origin === new URL(base).origin ? url : null;
        } catch (_) {
            return null;
        }
    }

    function readAssistantReportColor(row) {
        const direct = readExplicitReportColor(row);
        if (direct) return direct;
        const markers = row.querySelectorAll(REPORT_MARKERS);
        for (const marker of markers) {
            const color = readReportMarkerColor(marker);
            if (color) return color;
            const computed = marker.ownerDocument === document && marker.isConnected
                ? window.getComputedStyle?.(marker) : null;
            const fromImage = normalizeReportColor(computed?.backgroundImage);
            if (fromImage) return fromImage;
            const rgb = computed?.backgroundColor?.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
            if (rgb) {
                const [r, g, b] = rgb.slice(1).map(Number);
                if (g > r + 25 && g > b + 25) return 'green';
                if (b > r + 25 && b > g + 15) return 'blue';
                if (r > 170 && g > 120 && b < 120 && Math.abs(r - g) < 110) return 'yellow';
                if (r > g + 35 && r > b + 35) return 'red';
            }
        }
        return null;
    }

    function readAssistantLootType(row) {
        return readFarmLootMarker(row) || readFarmLootTable(row, true);
    }

    function readAssistantWall(row) {
        const marked = row.querySelector('[data-building="wall"],[data-wall-level],td.wall,td[class*="wall_level"]');
        const header = Array.from(row.closest('table')?.querySelectorAll('th') || []).find(cell => {
            const icon = cell.querySelector('img');
            return /wall|muralha/.test(normalizeText([
                cell.textContent, cell.className, cell.title, icon?.getAttribute('src'), icon?.title, icon?.alt,
            ].filter(Boolean).join(' ')));
        });
        const value = String(row.getAttribute('data-wall-level') ?? row.getAttribute('data-muralha') ??
            marked?.getAttribute('data-wall-level') ?? marked?.textContent ??
            row.cells[header?.cellIndex ?? 6]?.textContent ?? '').trim();
        return /^\d{1,2}$/.test(value) && Number(value) <= 20 ? Number(value) : null;
    }

    function readAssistantRowAttacks(row) {
        const fields = ['title', 'aria-label', 'data-title', 'data-attacks', 'data-attack-count'];
        const marker = '(?:ataques?|attacks?|angriffe?|attaques?)';
        const active = '(?:em curso|a decorrer|ativos?|active|running|in progress)';
        const countFirst = new RegExp(`^(\\d+)\\s*${marker}(?:\\s*${active})?\\b`);
        const countLast = new RegExp(`${marker}\\s*(?:${active})?\\s*[:=]\\s*(\\d+)`);
        const activeOnly = new RegExp(`^${marker}\\s*${active}\\b`);
        let count = 0;
        let sawCount = false;
        for (const element of [row, ...row.querySelectorAll(fields.map(name => `[${name}]`).join(','))]) {
            for (const key of fields) {
                const description = normalizeText(element.getAttribute(key));
                const direct = key === 'data-attacks' || key === 'data-attack-count';
                const match = description.match(countFirst) || description.match(countLast);
                if ((direct && /^\d+$/.test(description)) || match) {
                    sawCount = true;
                    count = Math.max(count, Number(match?.[1] ?? description));
                } else if (activeOnly.test(description)) {
                    count = Math.max(count, 1);
                }
            }
        }
        return sawCount || count ? count : row.querySelector('img[src*="/command/attack"],img[src*="/attack.png"]') ? 1 : 0;
    }

    function readAssistantNativeArguments(button) {
        const script = `${button?.getAttribute('onclick') || ''} ${button?.getAttribute('href') || ''}`;
        const match = script.match(/Accountmanager\.farm\.sendUnits\s*\(\s*[^,]+,\s*['"]?(\d+)['"]?\s*,\s*['"]?(\d+)/i);
        return match ? { target: match[1], template: match[2] } : null;
    }

    function getAssistantModelButton(row, model) {
        const button = row.querySelector(`a.farm_icon_${model}`);
        if (!button || button.classList.contains('farm_icon_disabled') || button.hasAttribute('disabled') ||
            button.getAttribute('aria-disabled') === 'true' || button.closest('.farm_icon_disabled')) return null;
        return button;
    }

    function getAssistantFarmTask(target, model) {
        const button = getAssistantModelButton(target.row, model);
        if (!button) return null;
        const templateId = assistantId(button.getAttribute('data-template-id') ||
            button.getAttribute('data-template') || readAssistantNativeArguments(button)?.template);
        return { target, model, button, distance: target.distance, templateId, units: readAssistantTemplateUnits(model, templateId, target.row) };
    }

    function readAssistantTemplateUnits(model, templateId, targetRow) {
        const templates = window.Accountmanager?.farm?.templates;
        const templatesById = templateId && templates
            ? templates[templateId] || Object.values(templates).find(value => String(value?.id ?? value?.template_id) === templateId)
            : null;
        const template = templatesById || templates?.[model] || templates?.[model.toUpperCase()];
        const units = {};
        for (const source of [template, template?.units, template?.unit_counts, template?.troops]) {
            for (const [unit, amount] of Object.entries(source || {})) {
                if (Object.hasOwn(UNIT_MINUTES_PER_FIELD, unit) && /^\d+$/.test(String(amount))) units[unit] = Number(amount);
            }
        }
        if (Object.values(units).some(amount => amount > 0) || model === 'c') return units;
        const form = document.querySelector('form[action*="action=edit_all"]') ||
            document.querySelector('#am_widget_Farm form[action*="am_farm"]') ||
            document.querySelector('form[action*="am_farm"]:has(input[name^="template"])');
        const rows = new Map();
        for (const input of form?.querySelectorAll('input[name]') || []) {
            const unit = Object.keys(UNIT_MINUTES_PER_FIELD).find(name =>
                new RegExp(`(?:^|\\[|_)${name}(?:\\]|$)`).test(input.name));
            if (!unit || !/^\d+$/.test(input.value)) continue;
            const row = input.closest('tr');
            if (!row || row === targetRow) continue;
            if (!rows.has(row)) rows.set(row, {});
            rows.get(row)[unit] = Number(input.value);
        }
        const icon = `.farm_icon_${model},.farm-icon-${model},img[src*="/farm/${model}."]`;
        for (const adjacent of [row => row, row => row.previousElementSibling, row => row.nextElementSibling]) {
            for (const [row, values] of rows) {
                if (adjacent(row)?.querySelector(icon)) return values;
            }
        }
        const presets = Array.from(rows.values());
        return presets.length === 2 ? presets[model === 'a' ? 0 : 1] : units;
    }

    function readAssistantFallbackUnits(model) {
        const iconSelector = `.farm_icon_${model},.farm-icon-${model},img[src*="/farm/${model}."]`;
        const button = document.querySelector(`#plunder_list a.farm_icon_${model},#am_widget_Farm a.farm_icon_${model}`);
        let templateId = assistantId(button?.getAttribute('data-template-id') ||
            button?.getAttribute('data-template') || readAssistantNativeArguments(button)?.template);
        if (!templateId) {
            const inputs = document.querySelectorAll('form[action*="edit_all"] input[type="hidden"],form[action*="am_farm"] input[type="hidden"]');
            let nextRowId = '';
            for (const input of inputs) {
                if (!/(?:templates?.*\[id\]|template_id)/i.test(input.name)) continue;
                const row = input.closest('tr');
                const id = assistantId(input.value);
                if (!row || !id) continue;
                if (row.querySelector(iconSelector) || row.previousElementSibling?.querySelector(iconSelector)) {
                    templateId = id;
                    break;
                }
                if (row.nextElementSibling?.querySelector(iconSelector)) nextRowId ||= id;
            }
            templateId ||= nextRowId;
        }
        const units = normalizeFarmUnits(readAssistantTemplateUnits(model, templateId, null));
        return Object.values(units).some(amount => amount > 0) ? units : state.settings.models[model].units;
    }

    function assistantFarmPageKey(urlValue = window.location.href) {
        const url = new URL(urlValue, window.location.href);
        for (const key of ['Farm_page', 'farm_page', 'page']) {
            const value = url.searchParams.get(key);
            if (/^\d+$/.test(value || '')) return `page:${Number(value)}`;
        }
        return 'page:0';
    }

    function findNextAssistantFarmPage(visitedPages = [], documentValue = document, pageUrl = window.location.href) {
        const current = new URL(pageUrl, window.location.href);
        const currentKey = assistantFarmPageKey(current);
        const visited = new Set(visitedPages);
        visited.add(currentKey);
        const pages = new Map();
        const selector = '#plunder_list_nav a[href],#plunder_list_nav option[value],.paged-nav-item a[href],.paged-nav a[href],.paged-nav option[value],#am_widget_Farm select[name*="page" i] option[value]';
        const controls = Array.from(documentValue.querySelectorAll(selector));
        const inferParameter = (...urls) => ['Farm_page', 'farm_page', 'page'].find(name =>
            urls.some(url => url?.searchParams.has(name)));
        const knownParameter = inferParameter(current, ...controls.map(control => assistantUrl(control.getAttribute('href'), current.href)));
        for (const control of controls) {
            const value = control.getAttribute('href') || control.value;
            if (!value) continue;
            let url = assistantUrl(value, current.href);
            if (/^\d+$/.test(value)) {
                const controlName = control.closest('select')?.name;
                const parameter = knownParameter || (['Farm_page', 'farm_page', 'page'].includes(controlName) ? controlName : 'Farm_page');
                url = new URL(current.href);
                url.searchParams.set(parameter, value);
            }
            if (!url || url.pathname !== current.pathname || url.searchParams.get('screen') !== 'am_farm' ||
                (url.searchParams.get('village') && url.searchParams.get('village') !== getVillageId()) ||
                ['action', 'ajax', 'ajaxaction'].some(name => url.searchParams.has(name))) continue;
            const parameter = inferParameter(url);
            if (!parameter) continue;
            const number = Number(url.searchParams.get(parameter));
            if (!Number.isInteger(number) || number < 0 || !/^\d+$/.test(url.searchParams.get(parameter))) continue;
            const next = new URL(url.href);
            next.searchParams.set('village', getVillageId());
            const sitter = current.searchParams.get('t');
            if (sitter && !next.searchParams.has('t')) next.searchParams.set('t', sitter);
            next.hash = '';
            const currentNumber = Number(currentKey.slice(5));
            if (number > currentNumber + 1) next.searchParams.set(parameter, String(currentNumber + 1));
            const key = assistantFarmPageKey(next);
            if (!visited.has(key) && Number(key.slice(5)) > currentNumber) pages.set(key, next.href);
        }
        const page = Array.from(pages).sort(([first], [second]) => Number(first.slice(5)) - Number(second.slice(5)))[0];
        return page ? { key: page[0], url: page[1] } : null;
    }

    function assistantTroopsAreMissing(units) {
        return Object.entries(units).some(([unit, required]) => {
            if (required <= 0) return false;
            const count = document.querySelector(`#units_home_${unit},#unit_count_${unit},#units_entry_all_${unit}`) ||
                document.getElementById(unit);
            if (!count || count.matches('input,select,textarea')) return false;
            const amount = String(count.textContent || '').trim().match(/^\(?([\d.,\s]+)\)?$/)?.[1];
            return Boolean(amount) && Number(amount.replace(/[.,\s]/g, '')) < required;
        });
    }

    async function sendAssistantFarmAttack(task, canSend) {
        const { target, model } = task;
        let currentTask = getAssistantFarmTask(target, model);
        const cancelled = () => ({ sent: false, cancelled: true, captcha: state.captchaPaused });
        if (!canSend() || !currentTask?.button.isConnected) return cancelled();
        if (assistantTroopsAreMissing(currentTask.units)) return { sent: false, noTroops: true };

        await reserveCommandSendSlot();
        currentTask = getAssistantFarmTask(target, model);
        if (!canSend() || !currentTask?.button.isConnected) return cancelled();
        if (assistantTroopsAreMissing(currentTask.units)) return { sent: false, noTroops: true };

        const startingCount = readAssistantRowAttacks(target.row);
        const errorAtStart = extractGamePageError(document);
        const jq = typeof window.jQuery === 'function' ? window.jQuery(document) : null;
        const endpoint = assistantUrl(window.Accountmanager?.send_units_link || window.Accountmanager?.farm?.send_units_link);
        let observedResponse = null;
        const trackedRequests = new WeakSet();
        const matchesRequest = settings => isAssistantSendRequest(settings, endpoint, currentTask);
        const sendEvent = 'ajaxSend.twPtAutoFarmAssistant';
        const completeEvent = 'ajaxComplete.twPtAutoFarmAssistant';
        const receiveStarted = (_event, xhr, settings) => {
            if (!matchesRequest(settings)) return;
            trackedRequests.add(xhr);
        };
        const receiveCompletion = (_event, xhr, settings) => {
            if (!trackedRequests.has(xhr) && !matchesRequest(settings)) return;
            observedResponse = readAssistantSendOutcome(xhr);
        };
        jq?.on(sendEvent, receiveStarted);
        jq?.on(completeEvent, receiveCompletion);
        try {
            const farm = window.Accountmanager?.farm;
            if (typeof farm?.sendUnits === 'function' && target.id && currentTask.templateId) {
                farm.sendUnits(currentTask.button, Number(target.id), Number(currentTask.templateId));
            } else {
                currentTask.button.click();
            }

            const timeoutAt = Date.now() + Math.min(APP.requestTimeoutMs, 10000);
            while (Date.now() < timeoutAt) {
                if (observedResponse) return observedResponse.sent
                    ? { ...observedResponse, units: currentTask.units }
                    : observedResponse;
                if (hasCaptchaChallenge(document)) {
                    pauseForCaptcha('Assistente de Saque');
                    return { sent: false, captcha: true };
                }
                const error = extractGamePageError(document);
                if (error && error !== errorAtStart) return rallyAttackFailure(error);
                if (readAssistantRowAttacks(target.row) > startingCount) return { sent: true, units: currentTask.units };
                await delay(80);
            }
            return rallyAttackFailure('O Assistente de Saque não confirmou o envio do ataque.', { uncertain: true });
        } catch (error) {
            return rallyAttackFailure(getAutomationErrorMessage(error), { uncertain: true });
        } finally {
            jq?.off(sendEvent, receiveStarted);
            jq?.off(completeEvent, receiveCompletion);
        }
    }

    function isAssistantSendRequest(settings, endpoint, task) {
        const request = assistantUrl(settings?.url);
        if (!request || String(settings.type || settings.method || '').toUpperCase() !== 'POST') return false;
        const endpointAction = endpoint?.searchParams.get('ajaxaction') || endpoint?.searchParams.get('action');
        const requestAction = request.searchParams.get('ajaxaction') || request.searchParams.get('action');
        const configuredEndpoint = endpoint && request.pathname === endpoint.pathname &&
            endpointAction && endpointAction === requestAction &&
            (!endpoint.searchParams.has('screen') || endpoint.searchParams.get('screen') === request.searchParams.get('screen'));
        const nativeEndpoint = /^(?:farm_)?send_units$/.test(requestAction || '') &&
            ['am_farm', 'accountmanager'].includes(request.searchParams.get('screen'));
        if (!configuredEndpoint && !nativeEndpoint) return false;
        const body = typeof settings.data === 'string' ? new URLSearchParams(settings.data) : settings.data;
        const read = key => body?.get?.(key) ?? body?.[key] ?? request.searchParams.get(key);
        const target = assistantId(read('target') ?? read('target_id') ?? read('village_id'));
        const template = assistantId(read('template_id') ?? read('template'));
        return Boolean(target && task.target.id === target && (!template || !task.templateId || task.templateId === template));
    }

    function readAssistantSendOutcome(xhr) {
        let data = xhr.responseJSON;
        if (!data && typeof xhr.responseText === 'string') {
            try {
                data = JSON.parse(xhr.responseText);
            } catch (_) {
                if (responseHasCaptcha(xhr.responseText)) return rallyAttackFailure('O jogo pediu CAPTCHA.');
            }
        }
        const result = data?.response ?? data?.data ?? data;
        const error = data?.error || data?.errors || result?.error || result?.errors ||
            (data?.success === false ? data.message || 'O Assistente de Saque recusou o envio.' : '');
        if (error) {
            return rallyAttackFailure(typeof error === 'string' ? error : JSON.stringify(error));
        }
        const status = Number(xhr.status);
        if (status === 429) return rallyAttackFailure('Pedido recusado pelo jogo (429).');
        if (status >= 200 && status < 300 && (
            data?.success === true || (typeof data?.success === 'string' && data.success.trim() && data.success !== 'false') ||
            result?.success === true || (typeof result?.success === 'string' && result.success.trim() && result.success !== 'false') ||
            ['command_id', 'attack_count', 'new_units', 'current_units'].some(key => result?.[key] != null)
        )) return { sent: true };
        return null;
    }

    async function sendRallyFarmAttack(target, units, sourceId, canSend, { catapultBuilding = null } = {}) {
        const originId = String(sourceId || '');
        const destination = {
            id: /^\d+$/.test(String(target?.id || '')) && Number(target.id) > 0 ? String(target.id) : '',
            x: Number(target?.x),
            y: Number(target?.y),
        };
        const generation = state.farmGeneration;
        const canContinue = () => (
            automationCanRun() && state.ownsWorker && generation === state.farmGeneration &&
            getVillageId() === originId && isWithinFarmRadius(destination, getEffectiveFarmRadius()) &&
            (typeof canSend !== 'function' || canSend())
        );
        const cancelled = () => ({ sent: false, cancelled: true, captcha: state.captchaPaused });
        const requestedUnits = Object.keys(UNIT_MINUTES_PER_FIELD)
            .filter(unit => unit !== 'snob' && Number.isSafeInteger(Number(units?.[unit])) && Number(units[unit]) > 0);
        const origin = getOriginCoordinates();
        if (
            !/^\d+$/.test(originId) || Number(originId) <= 0 || !requestedUnits.length ||
            target?.x == null || target?.y == null || destination.id === originId ||
            ![destination.x, destination.y].every(value => Number.isInteger(value) && value >= 0 && value <= 999) ||
            (origin?.x === destination.x && origin?.y === destination.y)
        ) {
            return rallyAttackFailure('Origem, alvo ou tropas do modelo inválidos.');
        }
        if (catapultBuilding !== null && (!requestedUnits.includes('catapult') || catapultBuilding !== 'wall')) {
            return rallyAttackFailure('O alvo de cerco requer catapultas apontadas à muralha.');
        }

        let initialLoaded = false;
        let submitted = false;
        let checkingAfterSubmission = false;
        try {
            if (!canContinue()) return cancelled();
            const initialUrl = new URL(buildDirectAttackUrl(destination.id, originId));
            ['mode', 'action', 'try', 'ajax', 'ajaxaction', 'h', workerUrlParameter].forEach(key => initialUrl.searchParams.delete(key));
            initialUrl.hash = '';
            if (!destination.id) {
                initialUrl.searchParams.delete('target');
                initialUrl.searchParams.set('x', String(destination.x));
                initialUrl.searchParams.set('y', String(destination.y));
            }
            const initialPage = await requestBackgroundPage(initialUrl.href, APP.requestTimeoutMs);
            initialLoaded = true;
            const initialDocument = new DOMParser().parseFromString(initialPage.text, 'text/html');
            const initialError = extractGamePageError(initialDocument);
            const commandForm = initialDocument.querySelector('#command-data-form');
            if (initialError || !isRallyAttackForm(commandForm, initialPage.url, originId, false)) {
                return rallyAttackFailure(initialError || 'Formulário de ataque da Praça de Reuniões indisponível.', {
                    sourceUnavailable: !initialError,
                });
            }
            const destinationError = rallyAttackDestinationError(commandForm, destination, originId);
            if (destinationError) return rallyAttackFailure(destinationError);

            let before = readRallyTargetCommands(initialDocument, destination);
            const commandData = serializeGameForm(commandForm);
            const fieldsByUnit = new Map();
            for (const unit of Object.keys(UNIT_MINUTES_PER_FIELD)) {
                const field = findRallyUnitInput(commandForm, unit);
                if (!field) continue;
                fieldsByUnit.set(unit, field.name);
                if (!requestedUnits.includes(unit)) {
                    if (!field.disabled) commandData.set(field.name, '');
                    continue;
                }
                const countElement = commandForm.querySelector(`#units_entry_all_${unit}`);
                const available = readRallyUnitCount(field, countElement);
                const required = Number(units[unit]);
                if (field.disabled || (available !== null && available < required)) {
                    const amount = field.disabled ? 0 : available;
                    return { sent: false, noTroops: true, message: `${FARM_UNITS[unit]} · ${amount} disponíveis, ${required} necessários.` };
                }
                commandData.set(field.name, String(required));
            }
            if (!fieldsByUnit.size) {
                return rallyAttackFailure('A Praça de Reuniões não apresentou os campos de tropas.', {
                    sourceUnavailable: true,
                });
            }
            const missingUnit = requestedUnits.find(unit => !fieldsByUnit.has(unit));
            if (missingUnit) {
                return { sent: false, noTroops: true, message: `Unidade do modelo indisponível nesta aldeia (${missingUnit}).` };
            }

            if (destination.id) {
                applyDirectAttackTarget(commandForm, commandData, destination);
            } else {
                commandData.delete('target');
                commandData.delete('target_id');
            }
            applyRallyCoordinates(commandForm, commandData, destination);
            addGameSubmitControl(commandForm, commandData, ['attack']);
            if (!commandData.has('attack')) commandData.set('attack', '1');
            commandData.delete('support');
            if (!canContinue()) return cancelled();

            const confirmationPage = await submitGameForm(commandForm, initialPage.url, commandData, APP.requestTimeoutMs);
            const confirmationDocument = new DOMParser().parseFromString(confirmationPage.text, 'text/html');
            const confirmationError = extractGamePageError(confirmationDocument);
            const confirmationForm = confirmationDocument.querySelector('#command-confirm-form,form[action*="action=command"]');
            if (confirmationError || !isRallyAttackForm(confirmationForm, confirmationPage.url, originId, true)) {
                return rallyAttackFailure(confirmationError || 'O jogo não apresentou a confirmação do ataque.');
            }
            const confirmationData = serializeGameForm(confirmationForm);
            const targetError = rallyAttackDestinationError(confirmationForm, destination, originId, true);
            if (targetError) return rallyAttackFailure(targetError);
            if (catapultBuilding && !setRallyCatapultBuilding(confirmationForm, confirmationData, catapultBuilding)) {
                return rallyAttackFailure('O jogo não disponibilizou a muralha como alvo das catapultas.');
            }
            if (/^(?:support|apoio|suporte)$/i.test(String(confirmationData.get('type') || confirmationData.get('command_type') || ''))) {
                return rallyAttackFailure('A confirmação apresentada pelo jogo corresponde a um apoio.');
            }
            const namesByUnit = new Map();
            for (const unit of Object.keys(UNIT_MINUTES_PER_FIELD)) {
                const expected = requestedUnits.includes(unit) ? Number(units[unit]) : 0;
                const names = [unit, `units[${unit}]`].filter(name => confirmationData.has(name));
                if (names.some(name => confirmationData.getAll(name).some(quantity => Number(quantity) !== expected))) {
                    return rallyAttackFailure('As tropas apresentadas na confirmação diferem das tropas do modelo.');
                }
                if (expected > 0) namesByUnit.set(unit, names[0] || fieldsByUnit.get(unit));
            }
            // Tal como no envio de batedores, reenviar as tropas e o destino
            // quando a página de confirmação não inclui todos os campos ocultos.
            for (const [unit, name] of namesByUnit) confirmationData.set(name, String(Number(units[unit])));
            if (destination.id) applyDirectAttackTarget(confirmationForm, confirmationData, destination);
            applyRallyCoordinates(confirmationForm, confirmationData, destination);
            addGameSubmitControl(confirmationForm, confirmationData, ['submit', 'send', 'attack']);
            if (before.count === null && canContinue()) {
                before = await fetchRallyTargetCommands(originId, destination);
            }
            await reserveCommandSendSlot();
            if (!canContinue()) return cancelled();

            submitted = true;
            const finalPage = await submitGameForm(confirmationForm, confirmationPage.url, confirmationData, APP.requestTimeoutMs);
            const finalDocument = new DOMParser().parseFromString(finalPage.text, 'text/html');
            const finalError = extractGamePageError(finalDocument);
            if (finalError) return rallyAttackFailure(finalError);
            if (finalDocument.querySelector('#command-confirm-form')) {
                return rallyAttackFailure('O jogo voltou a apresentar o formulário de confirmação.');
            }
            if (hasRallyAttackSuccessMessage(finalDocument) || hasNewRallyTargetCommand(before, readRallyTargetCommands(finalDocument, destination))) {
                return { sent: true };
            }
            if (before.count !== null && canContinue()) {
                checkingAfterSubmission = true;
                const after = await fetchRallyTargetCommands(originId, destination);
                if (hasNewRallyTargetCommand(before, after)) return { sent: true };
            }
            return rallyAttackFailure('A resposta do jogo não permitiu confirmar o envio do ataque.', { uncertain: true });
        } catch (error) {
            if (!submitted && !canContinue() && !state.captchaPaused) return cancelled();
            const outcome = rallyAttackFailure(getAutomationErrorMessage(error), {
                uncertain: submitted,
                sourceUnavailable: !initialLoaded,
            });
            // Uma falha ao consultar os comandos após o envio não esclarece
            // se o envio anterior chegou ao jogo.
            if (checkingAfterSubmission) outcome.uncertain = true;
            return outcome;
        }
    }

    function isRallyAttackForm(form, baseUrl, sourceId, confirmation) {
        if (!form || String(form.method).toLowerCase() !== 'post') return false;
        const url = new URL(form.getAttribute('action') || baseUrl, baseUrl);
        const currentUrl = new URL(window.location.href);
        const village = url.searchParams.get('village');
        if (url.origin !== currentUrl.origin || url.pathname !== currentUrl.pathname ||
            url.searchParams.get('screen') !== 'place' || (village && village !== sourceId)) return false;
        const action = url.searchParams.get('action');
        if (confirmation) return action === 'command';
        const step = url.searchParams.get('try');
        return form.id === 'command-data-form' &&
            (!action || action === 'confirm') && (!step || step === 'confirm');
    }

    function findRallyUnitInput(form, unit) {
        return form.querySelector(`input[name="${unit}"]:not([type=hidden]),input[name="units[${unit}]"]:not([type=hidden])`) ||
            form.querySelector(`input[name="${unit}"],input[name="units[${unit}]"]`);
    }

    function setRallyCatapultBuilding(form, data, building) {
        const standard = form.querySelector('select[name="building"]');
        const fields = standard ? [standard] : Array.from(form.querySelectorAll('select[name]'))
            .filter(field => /(?:building|catapult)/i.test(field.name));
        const choices = fields.flatMap(field => {
            if (field.disabled || field.matches(':disabled')) return [];
            return Array.from(field.options)
                .filter(option => option.value === building && !option.matches(':disabled'))
                .map(option => ({ field, option }));
        });
        if (choices.length !== 1) return false;
        const { field, option } = choices[0];
        data.set(field.name, option.value);
        return true;
    }

    function applyRallyCoordinates(form, data, target) {
        data.set('x', String(target.x));
        data.set('y', String(target.y));
        for (const [name, value] of Object.entries({
            target_x: target.x, target_y: target.y, input: `${target.x}|${target.y}`,
        })) {
            if (form.querySelector(`[name="${name}"]`)) data.set(name, String(value));
        }
    }

    function rallyAttackDestinationError(form, target, sourceId, verifyCoordinates = false) {
        const playerFields = form.querySelectorAll([
            '[name="target_player_id"]', '[name="target_owner_id"]',
            '[data-target-player-id]', '[data-target-owner-id]',
        ].join(','));
        const owners = Array.from(playerFields).map(field => (
            field.value || field.getAttribute('data-target-player-id') || field.getAttribute('data-target-owner-id')
        ));
        if (owners.some(value => /^\d+$/.test(String(value || '')) && Number(value) > 0)) {
            return 'A aldeia alvo agora pertence a um jogador.';
        }
        if (!verifyCoordinates) return '';

        const targetId = form.querySelector('[name="target_id"]')?.value || form.querySelector('[name="target"]')?.value;
        if (/^\d+$/.test(String(targetId || '')) && Number(targetId) > 0 && (
            targetId === sourceId || (target.id && targetId !== target.id)
        )) return 'O alvo da confirmação difere do alvo do relatório.';

        const x = form.querySelector('[name="target_x"],[name="x"]')?.value;
        const y = form.querySelector('[name="target_y"],[name="y"]')?.value;
        if (/^\d{1,3}$/.test(String(x || '')) && /^\d{1,3}$/.test(String(y || '')) && (
            Number(x) !== target.x || Number(y) !== target.y
        )) return 'As coordenadas da confirmação diferem das do relatório.';

        const destinationLinks = Array.from(form.querySelectorAll('a[href*="screen=info_village"]')).filter(link => {
            const id = getRallyLinkId(link);
            return id && id !== sourceId;
        });
        if (destinationLinks.length === 1) {
            const link = destinationLinks[0];
            const coordinates = getCoordinates(link.textContent);
            const village = getRallyLinkId(link);
            if ((target.id && village !== target.id) ||
                (coordinates && (coordinates.x !== target.x || coordinates.y !== target.y))) {
                return 'A aldeia da confirmação difere da aldeia do relatório.';
            }
            const owner = link.closest('tr')?.querySelector('a[href*="screen=info_player"]');
            if ((coordinates || (target.id && village === target.id)) && owner && getRallyLinkId(owner) !== '0') {
                return 'A aldeia alvo agora pertence a um jogador.';
            }
        }
        return '';
    }

    function getRallyLinkId(link) {
        try {
            const id = new URL(link.getAttribute('href'), window.location.href).searchParams.get('id');
            return /^\d+$/.test(String(id || '')) ? id : '';
        } catch (_) {
            return '';
        }
    }

    function readRallyUnitCount(field, countElement) {
        const value = field.getAttribute('data-all-count') ?? field.getAttribute('data-count') ?? countElement?.textContent;
        const match = String(value ?? '').trim().match(/^\(?([\d.,\s]+)\)?$/);
        const digits = match?.[1].replace(/[.,\s]/g, '');
        return digits ? Number(digits) : null;
    }

    async function fetchRallyTargetCommands(sourceId, target) {
        const url = new URL(buildActiveCommandsUrl(sourceId, 'command'));
        ['target', 'target_id', 'x', 'y', 'try'].forEach(key => url.searchParams.delete(key));
        const response = await requestBackgroundPage(url.href, APP.requestTimeoutMs);
        const documentValue = new DOMParser().parseFromString(response.text, 'text/html');
        return readRallyTargetCommands(documentValue, target);
    }

    function readRallyTargetCommands(documentValue, target) {
        const root = documentValue.querySelector('#commands_outgoings,[id*="commands_outgoing"],.commands_outgoings');
        const ids = new Set();
        if (!root) {
            const snapshot = extractTravellingCommands(documentValue);
            return { count: snapshot.recognized && !snapshot.commands.length ? 0 : null, ids };
        }
        const targetKey = `coord:${target.x}|${target.y}`;
        let count = 0;
        for (const row of root.querySelectorAll('tr,.command-row:not(tr)')) {
            if (row.matches('.command-row:not(tr)') && row.closest('tr') && root.contains(row.closest('tr'))) continue;
            if (row.querySelector('img[src*="command/support"],img[src*="command/return"]')) continue;
            const commandLinks = Array.from(row.querySelectorAll('a[href*="screen=info_command"]'));
            if (!commandLinks.length && !row.querySelector('img[src*="command/attack"]')) continue;
            const keys = extractTravellingCommandKeys(row);
            if (!keys.has(targetKey) && !(target.id && keys.has(`village:${target.id}`))) continue;
            count += 1;
            for (const link of commandLinks) {
                const id = getRallyLinkId(link);
                if (id) ids.add(id);
            }
        }
        return { count, ids };
    }

    function hasNewRallyTargetCommand(before, after) {
        return before.count !== null && after.count !== null && (
            after.count > before.count || (
                before.ids.size === before.count && Array.from(after.ids).some(id => !before.ids.has(id))
            )
        );
    }

    function hasRallyAttackSuccessMessage(documentValue) {
        const messages = documentValue.querySelectorAll('#success,.success,.success_box,.success-message,[role="status"]');
        return Array.from(messages).some(element => (
            /(?:ataque|comando) (?:foi )?(?:enviado|lancado)|(?:attack|command) (?:has been |was )?sent/i.test(normalizeText(element.textContent))
        ));
    }

    function rallyAttackFailure(message, { uncertain = false, sourceUnavailable = false } = {}) {
        const captcha = state.captchaPaused || isCaptchaMessage(message);
        if (captcha) {
            if (!state.captchaPaused) pauseForCaptcha('resposta da Praça de Reuniões', true);
            return { sent: false, captcha: true, message };
        }
        if (isNoTroopsMessage(message) || errorMeansNoScouts(message)) return { sent: false, noTroops: true, message };
        if (isCommandRateLimitMessage(message) || /\(429\)/.test(message)) return { sent: false, rateLimited: true, message };
        return { sent: false, error: true, uncertain, sourceUnavailable, message };
    }

    async function sendFarmTask(task) {
        const { target, model, distance, units } = task;
        const sourceId = getVillageId();
        const run = ensureRunState();
        const assistantFallback = target.withoutReport && run.round.mode === 'assistant';
        const canSend = () => {
            const currentRun = readRunState();
            const currentConfig = state.settings.models[model];
            if (!isSameFarmRound(currentRun, run) || !currentConfig.enabled ||
                currentRun.round.exhaustedModels.includes(model) || getFarmModelRefusal(currentRun, target, model)) return false;
            const currentUnits = assistantFallback ? readAssistantFallbackUnits(model) : currentConfig.units;
            return (assistantFallback || farmModelIsConfigured(currentConfig)) &&
                !farmTargetWasSent(currentRun, target) &&
                !wallBreakerBlocksFarmSend(target) &&
                !getRallyFarmFilterReason(currentConfig, target, distance) &&
                Object.keys(units).every(unit => units[unit] === currentUnits[unit]) &&
                modelHasCapacity(model, currentConfig) &&
                (!currentConfig.sameVillage.enabled ||
                    countAttacksForTarget(target) < getSameVillageLimit(currentConfig));
        };

        const unitSpeed = await loadWorldUnitSpeed();
        const outcome = await sendRallyFarmAttack(target, units, sourceId, canSend);
        return finishFarmSend(outcome, run, {
            model, sourceId, distance, unitSpeed,
            minutesPerField: getFarmUnitsTravelSpeed(units),
            targetId: target.id,
            targetKey: target.key,
            targetCoord: `${target.x}|${target.y}`,
            color: target.color,
            withoutReport: target.withoutReport === true,
        });
    }

    function isSameFarmRound(current, original) {
        return current?.sessionId === original.sessionId &&
            current.round.number === original.round.number &&
            current.round.mode === original.round.mode &&
            current.round.phase === 'farming' &&
            current.round.currentVillageId === original.round.currentVillageId;
    }

    function getFarmUnitsTravelSpeed(units) {
        const speeds = Object.keys(units || {}).filter(unit => units[unit] > 0)
            .map(unit => UNIT_MINUTES_PER_FIELD[unit]).filter(Number.isFinite);
        return speeds.length ? Math.max(...speeds) : UNIT_MINUTES_PER_FIELD.snob;
    }

    function finishFarmSend(outcome, run, details) {
        if (outcome.uncertain) {
            setRallyFarmStatus(run, `${details.targetCoord} · o jogo não confirmou o envio.`);
            stopWithWorkerNotice(
                'O jogo não confirmou o último envio. O AutoFarm foi desligado. Verifica os comandos de saída na Praça de Reuniões antes de voltar a ligar.',
                !outcome.captcha
            );
            return outcome;
        }
        if (!outcome.sent) return outcome;

        if (isSameFarmRound(readRunState(), run)) {
            state.farmSent += 1;
            recordFarmSend(details.model, details);
        } else {
            // Um envio confirmado pode regressar depois de a ronda ter sido reiniciada.
            registerActiveAttack(details);
        }
        console.info(`[${APP.shortName}] Modelo ${details.model.toUpperCase()} enviado para ${details.targetCoord || details.targetKey} · ${FARM_MODES[run.round.mode]}.`);
        return outcome;
    }

    function isNoTroopsMessage(value) {
        return /(?:nao (?:existem|ha) unidades suficientes|unidades insuficientes|tropas insuficientes|not enough units|insufficient (?:units|troops)|no hay suficientes unidades|nicht genug einheiten|pas assez d.unites)/i.test(
            normalizeText(value)
        );
    }

    function isCaptchaMessage(value) {
        return /(?:captcha|protecao contra bots|verificacao (?:da |de )?protecao (?:de |do )?bot|bot protection|verify (?:that )?you are human|nao sou (?:um )?robo|not a robot)/i.test(
            normalizeText(value)
        );
    }

    function isCommandRateLimitMessage(value) {
        const text = normalizeText(value);
        return /(?:demasiados|muitos|too many|zu viele|demasiados) (?:ataques|comandos|pedidos|requests)/.test(text) ||
            /(?:5|cinco).*(?:ataques|comandos).*(?:segundo|second)/.test(text) ||
            /(?:ataques|comandos).*(?:5|cinco).*(?:segundo|second)/.test(text);
    }

    async function reserveCommandSendSlot() {
        while (true) {
            if (hasCaptchaChallenge(document)) pauseForCaptcha('página do jogo');
            if (!automationCanRun()) {
                throw new Error(state.captchaPaused
                    ? 'Envio interrompido por verificação/CAPTCHA.'
                    : 'Envio interrompido porque o AutoFarm foi desligado.');
            }
            const now = Date.now();
            state.recentCommandSends = state.recentCommandSends.filter(timestamp => (
                now - timestamp < APP.commandRateWindowMs
            ));
            if (state.recentCommandSends.length < APP.commandRateMaximum) {
                state.recentCommandSends.push(now);
                return;
            }
            const oldest = Math.min(...state.recentCommandSends);
            await delay(Math.max(
                20,
                oldest + APP.commandRateWindowMs + APP.commandRateSafetyMs - now
            ));
        }
    }

    function randomizedAttackDelay() {
        const base = state.settings?.general?.attackIntervalMs || APP.defaultAttackMs;
        const variation = base * 0.10;
        return Math.round(base - variation + (Math.random() * variation * 2));
    }

    function randomizedRoundPauseMs(baseSeconds) {
        const base = Math.max(1, Number(baseSeconds) || DEFAULT_SETTINGS.general.roundPauseSeconds) * 1000;
        const variation = base * 0.10;
        return Math.round(base - variation + (Math.random() * variation * 2));
    }

    function normalizeReportColor(value) {
        const text = normalizeText(String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2'));
        const red = /\b(?:red|vermelh[oa]s?)\b/.test(text);
        const blue = /\b(?:blue|azul|azuis)\b/.test(text);
        const yellow = /\b(?:yellow|amarel[oa]s?)\b/.test(text);
        const green = /\b(?:green|verdes?)\b/.test(text);
        if (red && blue) return 'redBlue';
        if (red && yellow) return 'redYellow';
        if (blue) return 'blue';
        if (green) return 'green';
        if (yellow) return 'yellow';
        if (red) return 'red';
        return null;
    }

    function getOriginCoordinates() {
        const village = window.game_data?.village;
        if (!village) return null;
        return parseMapCoordinates(village.x, village.y) || getCoordinates(village.coord);
    }

    function isWithinFarmRadius(target, radius) {
        const origin = getOriginCoordinates();
        if (!origin || !Number.isInteger(target?.x) || !Number.isInteger(target?.y)) return false;
        const distance = Math.hypot(target.x - origin.x, target.y - origin.y);
        return distance > 0 && distance <= radius;
    }

    function getEffectiveFarmRadius(localRadius = Infinity) {
        return Math.min(localRadius, state.settings?.farm?.radius ?? DEFAULT_SETTINGS.farm.radius);
    }

    function parseMapCoordinates(x, y) {
        return /^\d{1,3}$/.test(String(x ?? '').trim()) && /^\d{1,3}$/.test(String(y ?? '').trim())
            ? { x: Number(x), y: Number(y) } : null;
    }

    function getCoordinates(value) {
        const match = String(value || '').match(/\b(\d{1,3})\s*[|]\s*(\d{1,3})\b/);
        return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
    }

    function normalizeText(value) {
        return String(value || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function delay(ms) {
        return new Promise(resolve => window.setTimeout(resolve, ms));
    }

    function resetRunState() {
        const run = {
            sessionId: makeId(),
            startedAt: Date.now(),
            counts: { a: 0, b: 0, c: 0 },
            round: {
                number: 1,
                phase: 'start',
                mode: state.settings?.farm?.mode || DEFAULT_SETTINGS.farm.mode,
                pauseUntil: 0,
                farmCompleted: false,
                targets: {},
                refusedModels: {},
                spy: { sent: 0, attempted: {} },
                groupId: '',
                groupName: '',
                villages: [],
                completedVillages: [],
                currentVillageId: '',
                exhaustedModels: [],
            },
            lastSend: null,
        };
        localStorage.setItem(keys.run, JSON.stringify(run));
        state.farmSent = 0;
        renderModelCounts();
        return run;
    }

    function ensureRunState() {
        return readRunState() || resetRunState();
    }

    function readRunState() {
        try {
            const run = JSON.parse(localStorage.getItem(keys.run) || 'null');
            if (!run || typeof run !== 'object' || !run.sessionId || !run.counts) return null;
            return {
                sessionId: String(run.sessionId),
                startedAt: Number(run.startedAt) || Date.now(),
                counts: {
                    a: integerValue(run.counts.a, 0, 0, 1000000),
                    b: integerValue(run.counts.b, 0, 0, 1000000),
                    c: integerValue(run.counts.c, 0, 0, 1000000),
                },
                round: normalizeRoundState(run.round),
                lastSend: normalizeLastSend(run.lastSend),
            };
        } catch (_) {
            return null;
        }
    }

    function recordFarmSend(model, details = {}) {
        const run = ensureRunState();
        const { targetKey, color } = details;
        const now = Date.now();
        run.counts[model] = (run.counts[model] || 0) + 1;
        run.round.targets[targetKey] = { model, sent: 1, lastAt: now, withoutReport: details.withoutReport === true };
        run.lastSend = { model, color, targetKey, at: now };
        registerActiveAttack({ ...details, sentAt: now });
        writeRunState(run);
    }

    function getSameVillageLimit(config) {
        return config?.sameVillage?.enabled
            ? integerValue(config.sameVillage.max, 2, 1, 50)
            : 1;
    }

    function modelHasCapacity(model, config, activeCounts) {
        const active = activeCounts?.[model] ?? getActiveAttackCount(model);
        return !config?.maxAttacks?.enabled || active < config.maxAttacks.max;
    }

    function renderModelCounts() {
        if (!state.settingsPanel || !state.settings) return;
        const run = readRunState();
        ['a', 'b', 'c'].forEach(model => {
            const roundCount = run?.counts?.[model] || 0;
            const activeCount = getActiveAttackCount(model);
            const limit = state.settings.models[model].maxAttacks;
            const maximum = limit.enabled ? limit.max : '∞';
            const activeBadge = state.settingsPanel.querySelector(`[data-model-active-count="${model}"]`);
            const roundBadge = state.settingsPanel.querySelector(`[data-model-round-count="${model}"]`);
            const activeValue = state.settingsPanel.querySelector(`[data-model-active-value="${model}"]`);
            const roundValue = state.settingsPanel.querySelector(`[data-model-round-value="${model}"]`);
            const nextImpact = getNextActiveImpact(model);
            if (activeBadge) {
                activeBadge.title = nextImpact
                    ? `${activeCount} ataque(s) a caminho do alvo. Próximo impacto previsto: ${formatClock(nextImpact)}.`
                    : `${activeCount} ataque(s) em curso.`;
            }
            if (activeValue) activeValue.textContent = `${activeCount}/${maximum}`;
            if (roundBadge) {
                roundBadge.title = `${roundCount} ataque(s) lançados na ronda atual.`;
            }
            if (roundValue) roundValue.textContent = `${roundCount}/${maximum}`;
        });
        const spyActive = getActiveAttackCount('spy');
        const spyRound = run?.round?.spy?.sent || 0;
        const spyMaximum = state.settings.spy.maxAttacks;
        const spyActiveBadge = state.settingsPanel.querySelector('[data-spy-active-count]');
        const spyRoundBadge = state.settingsPanel.querySelector('[data-spy-round-count]');
        const spyActiveValue = state.settingsPanel.querySelector('[data-spy-active-value]');
        const spyRoundValue = state.settingsPanel.querySelector('[data-spy-round-value]');
        const spyNextImpact = getNextActiveImpact('spy');
        if (spyActiveBadge) {
            spyActiveBadge.title = spyNextImpact
                ? `${spyActive} espionagem(ns) a caminho. Próximo impacto previsto: ${formatClock(spyNextImpact)}.`
                : `${spyActive} espionagem(ns) em curso.`;
        }
        if (spyActiveValue) spyActiveValue.textContent = `${spyActive}/${spyMaximum}`;
        if (spyRoundBadge) {
            spyRoundBadge.title = `${spyRound} espionagem(ns) lançada(s) na ronda atual.`;
        }
        if (spyRoundValue) spyRoundValue.textContent = `${spyRound}/${spyMaximum}`;
        if (!state.spyRunning && state.settings.spy.enabled) setSpyStatus('Pronto');
    }

    function readActiveAttacks() {
        const now = Date.now();
        let stored = [];
        let changed = false;
        try {
            const parsed = JSON.parse(localStorage.getItem(keys.activeAttacks) || '[]');
            stored = Array.isArray(parsed) ? parsed : [];
            if (!Array.isArray(parsed)) changed = true;
        } catch (_) {
            changed = true;
        }

        const clean = [];
        stored.slice(-10000).forEach(value => {
            if (!value || typeof value !== 'object') {
                changed = true;
                return;
            }
            const model = ['a', 'b', 'c', 'spy'].includes(value.model) ? value.model : '';
            const sentAt = Math.max(0, Number(value.sentAt) || now);
            const distance = Number.isFinite(Number(value.distance))
                ? Math.max(0.01, Number(value.distance))
                : 999;
            const minutesPerField = Math.max(1, Number(value.minutesPerField) || 35);
            const unitSpeed = Math.max(0.01, Number(value.unitSpeed) || 1);
            const predictedImpactAt = sentAt + Math.ceil(
                distance * minutesPerField * 60 * 1000 * unitSpeed
            ) + APP.impactSafetyMs;
            const impactAt = Math.max(sentAt, Number(value.impactAt) || predictedImpactAt);
            if (!model || impactAt <= now) {
                changed = true;
                return;
            }
            if (!Number(value.impactAt)) changed = true;
            clean.push({
                id: String(value.id || makeId()),
                model,
                sourceId: String(value.sourceId || ''),
                targetKey: String(value.targetKey || ''),
                targetCoord: String(value.targetCoord || ''),
                sentAt,
                impactAt,
                distance,
                minutesPerField,
                unitSpeed,
            });
        });

        if (changed || clean.length !== stored.length) writeActiveAttacks(clean);
        return clean;
    }

    function writeActiveAttacks(attacks) {
        try {
            localStorage.setItem(keys.activeAttacks, JSON.stringify((attacks || []).slice(-10000)));
        } catch (error) {
            console.warn(`[${APP.shortName}] Não foi possível guardar os ataques em curso.`, error);
        }
    }

    function syncActiveAttacksWithGame(force) {
        const sourceId = getVillageId();
        if (!/^\d+$/.test(sourceId) || state.destroyed || state.captchaPaused) return Promise.resolve(false);
        if (state.activeSyncPromise) return state.activeSyncPromise;
        const syncStorageKey = `${keys.activeSyncAt}.${sourceId}`;
        const lastSyncAt = Math.max(
            state.activeSyncSourceId === sourceId ? state.activeSyncAt : 0,
            Number(sessionStorage.getItem(syncStorageKey)) || 0
        );
        if (!force && Date.now() - lastSyncAt < APP.activeSyncMs) {
            return Promise.resolve(false);
        }

        state.activeSyncAt = Date.now();
        state.activeSyncSourceId = sourceId;
        sessionStorage.setItem(syncStorageKey, String(state.activeSyncAt));
        state.activeSyncPromise = (async () => {
            let snapshot = null;
            let lastError = null;
            for (const mode of ['command', 'commands']) {
                try {
                    const page = await requestBackgroundPage(buildActiveCommandsUrl(sourceId, mode), 15000);
                    const documentValue = new DOMParser().parseFromString(page.text, 'text/html');
                    if (hasCaptchaChallenge(documentValue)) {
                        throw new Error('O jogo pediu uma verificação ao atualizar os ataques em curso.');
                    }
                    const candidate = extractTravellingCommands(documentValue);
                    if (candidate.recognized) {
                        snapshot = candidate;
                        break;
                    }
                } catch (error) {
                    lastError = error;
                }
            }

            if (!snapshot) {
                if (lastError) throw lastError;
                return false;
            }
            if (getVillageId() !== sourceId || state.destroyed) return false;

            const attacks = readActiveAttacks();
            const syncNow = Date.now();
            const activeBefore = new Set(attacks.filter(attack => (
                attack.sourceId === sourceId && attack.impactAt > syncNow
            )).map(attack => attack.id));
            const reconciled = reconcileActiveAttacks(attacks, sourceId, snapshot.commands);
            const activeAfter = new Set(reconciled.filter(attack => (
                attack.sourceId === sourceId && attack.impactAt > syncNow
            )).map(attack => attack.id));
            const released = Array.from(activeBefore).filter(id => !activeAfter.has(id)).length;
            if (reconciled.length === attacks.length && released === 0) return false;

            writeActiveAttacks(reconciled);
            renderModelCounts();
            if (
                automationCanRun() &&
                state.ownsWorker &&
                ensureRunState().round.phase === 'farming'
            ) {
                scheduleFarmStep(100);
            }
            console.info(
                `[${APP.shortName}] Ataques a caminho sincronizados com o Ponto de Encontro: ` +
                `${released} comando(s) já atingiram o alvo ` +
                'ou deixaram de estar em saída.'
            );
            return true;
        })().catch(error => {
            console.warn(
                `[${APP.shortName}] Não foi possível confirmar os ataques em curso no jogo; ` +
                'mantida a previsão local.',
                error
            );
            return false;
        }).finally(() => {
            state.activeSyncPromise = null;
        });
        return state.activeSyncPromise;
    }

    function buildActiveCommandsUrl(sourceId, mode) {
        const url = new URL(buildFarmUrl(sourceId, 'rally'));
        url.searchParams.set('village', String(sourceId));
        url.searchParams.set('screen', 'place');
        url.searchParams.set('mode', mode);
        url.searchParams.delete(workerUrlParameter);
        url.hash = '';
        return url.href;
    }

    function extractTravellingCommands(documentValue, returnHomeKeys = null) {
        const returnSelector = '#commands_returns,#commands_returning,[id*="commands_return"],.commands_returns,.commands_returning,[class*="commands_return"]';
        const incomingSelector = '#commands_incomings,[id*="commands_incoming"]';
        const includesReturns = Boolean(returnHomeKeys);
        const roots = Array.from(documentValue.querySelectorAll([
            '#commands_outgoings',
            '[id*="commands_outgoing"]',
            '.commands_outgoings',
        ].join(',')));
        if (includesReturns) {
            roots.push(...documentValue.querySelectorAll(returnSelector));
            const returnRows = Array.from(documentValue.querySelectorAll('#content_value tr,#content_value .command-row'))
                .filter(row => row.querySelector('td') && isFarmReturningCommand(row));
            roots.push(...returnRows);
        }
        if (!roots.length) {
            const fallbackRows = Array.from(documentValue.querySelectorAll([
                '#content_value .command-row',
                '#content_value table[id*="command"] tr',
                '#content_value table[class*="command"] tr',
            ].join(','))).filter(row => (
                !row.closest(incomingSelector) &&
                (includesReturns || (!row.closest(returnSelector) &&
                    !/(?:return|returning|regresso|retorno)/i.test(`${row.id} ${row.className}`))) &&
                row.querySelector('td')
            ));
            if (fallbackRows.length) roots.push(...fallbackRows);
        }
        if (!roots.length) {
            const text = normalizeText(documentValue.body?.textContent || '');
            const empty = /(?:nao (?:ha|existem) comandos|sem comandos|nenhum comando|no commands|keine befehle|no hay comandos|aucun(?:e)? commande|nessun comando)/.test(text);
            return {
                recognized: Boolean(
                    (empty && documentValue.querySelector('#content_value,#contentContainer')) ||
                    documentValue.querySelector('#command-data-form')
                ),
                commands: [],
            };
        }

        const rows = new Set();
        roots.forEach(root => {
            if (root.matches('tr,.command-row')) rows.add(root);
            root.querySelectorAll('tr,.command-row').forEach(row => rows.add(row));
        });
        const commands = [];
        rows.forEach(row => {
            const returnRoot = row.closest(returnSelector);
            const returning = returnRoot || (includesReturns && isFarmReturningCommand(row));
            if (row.closest(incomingSelector) && (!includesReturns || !returning)) return;
            if (!includesReturns && (returnRoot ||
                /(?:return|returning|regresso|retorno)/i.test(`${row.id} ${row.className}`) ||
                row.querySelector('img[src*="command/return"],img[src*="command/support"]'))) return;
            if (includesReturns && isFarmSupportCommand(row)) return;
            if (includesReturns && row.matches('.command-row:not(tr)') && row.closest('tr') && rows.has(row.closest('tr'))) return;
            if (!row.querySelector('td')) return;
            const looksLikeCommand = Boolean(row.querySelector([
                '.timer',
                '[data-endtime]',
                '.quickedit',
                'a[href*="screen=info_command"]',
                'img[src*="command/"]',
            ].join(','))) || /(?:command|attack|outgoing)/i.test(`${row.id} ${row.className}`);
            if (!looksLikeCommand) return;
            if (includesReturns) {
                commands.push(readFarmTargetCommand(row, returnHomeKeys, Boolean(returning)));
            } else {
                commands.push({ keys: extractTravellingCommandKeys(row) });
            }
        });
        return { recognized: true, commands };
    }

    function isFarmReturningCommand(row) {
        if (row.querySelector('img[src*="command/return"],img[src*="/return."],img[src*="/back."],img[src*="/return_"]')) return true;
        const label = row.querySelector('.quickedit-label')?.textContent || '';
        const returning = /\b(?:return(?:ing)?|regresso|regressa|retorno|retorna)\b/;
        return returning.test(normalizeText(`${row.id} ${row.className}`)) ||
            normalizeText(label).search(returning) === 0;
    }

    function isFarmSupportCommand(row) {
        if (row.querySelector('img[src*="command/support"],img[src*="/support."]')) return true;
        const label = row.querySelector('.quickedit-label')?.textContent || '';
        return /\b(?:support|apoio|apoiar|suporte)\b/.test(normalizeText(`${row.id} ${row.className}`)) ||
            /^(?:(?:regresso|retorno|return(?:ing)?)\s+(?:(?:de|do|from)\s+)?)?(?:support|apoio|apoiar|suporte)\b/.test(normalizeText(label));
    }

    function readFarmTargetCommand(row, homeKeys, returning) {
        const label = row.querySelector('.quickedit-label,[data-role="target"],[data-command-target],.command-target,.target');
        const targetCell = label?.closest('td') || label;
        const readTargetKeys = element => {
            const keys = extractTravellingCommandKeys(element);
            for (const key of keys) {
                if (homeKeys.has(key)) keys.delete(key);
            }
            return keys;
        };
        let keys = !returning && targetCell ? readTargetKeys(targetCell) : new Set();
        if (!keys.size) {
            keys = readTargetKeys(row);
        }
        const link = row.querySelector('a[href*="screen=info_command"]');
        const id = (link && getRallyLinkId(link)) || row.querySelector('input[name^="id_"]')?.name?.match(/^id_(\d+)$/)?.[1] || '';
        return { id, keys };
    }

    function extractTravellingCommandKeys(row) {
        const keys = new Set();
        const description = `${row.textContent || ''} ${row.outerHTML || ''}`;
        for (const match of description.matchAll(/(\d{1,3})\s*[|]\s*(\d{1,3})/g)) {
            keys.add(`coord:${Number(match[1])}|${Number(match[2])}`);
        }
        const elements = row.querySelectorAll('[data-target-id],[data-village-id],a[href]');
        for (const element of [row, ...elements]) {
            const href = element.getAttribute('href');
            const url = assistantUrl(href);
            const isVillageLink = url?.searchParams.get('screen') === 'info_village';
            const direct = String(
                element.getAttribute('data-target-id') ||
                element.getAttribute('data-village-id') ||
                (isVillageLink && element.getAttribute('data-id')) ||
                ''
            );
            if (/^[1-9]\d*$/.test(direct)) keys.add(`village:${direct}`);
            const target = url?.searchParams.get('target') || (isVillageLink ? url.searchParams.get('id') : null);
            if (/^[1-9]\d*$/.test(String(target || ''))) keys.add(`village:${target}`);
        }
        return keys;
    }

    function reconcileActiveAttacks(attacksValue, sourceId, commandsValue) {
        const now = Date.now();
        const attacks = Array.isArray(attacksValue) ? attacksValue : [];
        const commands = (Array.isArray(commandsValue) ? commandsValue : []).map(command => ({
            keys: command?.keys instanceof Set ? command.keys : new Set(command?.keys || []),
            used: false,
        }));
        const current = attacks.filter(attack => attack.sourceId === sourceId)
            .sort((first, second) => second.sentAt - first.sentAt);
        const keepIds = new Set();

        current.forEach(attack => {
            if (attack.impactAt <= now) {
                keepIds.add(attack.id);
                return;
            }
            const keys = new Set([
                attack.targetKey,
                attack.targetCoord ? `coord:${attack.targetCoord}` : '',
            ].filter(Boolean));
            const matched = commands.find(command => (
                !command.used && Array.from(keys).some(key => command.keys.has(key))
            ));
            if (matched) {
                matched.used = true;
                keepIds.add(attack.id);
            }
        });

        current.forEach(attack => {
            if (keepIds.has(attack.id)) return;
            if (now - attack.sentAt <= APP.activeSyncGraceMs) {
                keepIds.add(attack.id);
                return;
            }
            const anonymous = commands.find(command => !command.used && command.keys.size === 0);
            if (anonymous) {
                anonymous.used = true;
                keepIds.add(attack.id);
                return;
            }
        });

        return attacks.filter(attack => (
            attack.sourceId !== sourceId || keepIds.has(attack.id)
        ));
    }

    function registerActiveAttack(details) {
        const sentAt = Math.max(0, Number(details.sentAt) || Date.now());
        const distance = Number.isFinite(Number(details.distance))
            ? Math.max(0.01, Number(details.distance))
            : 999;
        const minutesPerField = Math.max(1, Number(details.minutesPerField) || 35);
        const unitSpeed = Math.max(0.01, Number(details.unitSpeed) || 1);
        const travelMs = distance * minutesPerField * 60 * 1000 * unitSpeed;
        const attack = {
            id: makeId(),
            model: details.model,
            sourceId: String(details.sourceId || getVillageId() || ''),
            targetKey: String(details.targetKey || ''),
            targetCoord: String(details.targetCoord || ''),
            sentAt,
            impactAt: sentAt + Math.ceil(travelMs) + APP.impactSafetyMs,
            distance,
            minutesPerField,
            unitSpeed,
        };
        const attacks = readActiveAttacks();
        attacks.push(attack);
        writeActiveAttacks(attacks);
        if (state.targetCommands) {
            // O ataque confirmado ocupa uma vaga até à próxima leitura das idas e dos regressos.
            const keys = new Set([attack.targetKey]);
            if (details.targetId) keys.add(`village:${details.targetId}`);
            if (attack.targetCoord) keys.add(`coord:${attack.targetCoord}`);
            keys.delete('');
            state.targetCommands.commands.push({ keys });
        }
        return attack;
    }

    function getActiveAttackCount(model) {
        return getActiveAttackCounts()[model] || 0;
    }

    function getActiveAttacksForCurrentVillage() {
        const sourceId = getVillageId();
        return readActiveAttacks().filter(attack => !sourceId || attack.sourceId === sourceId);
    }

    function getActiveAttackCounts(attacksValue) {
        const counts = { a: 0, b: 0, c: 0, spy: 0 };
        const attacks = Array.isArray(attacksValue)
            ? attacksValue
            : getActiveAttacksForCurrentVillage();
        attacks.forEach(attack => {
            if (attack.model in counts && attack.impactAt > Date.now()) counts[attack.model] += 1;
        });
        return counts;
    }

    function getNextActiveImpact(model) {
        const sourceId = getVillageId();
        const impactTimes = readActiveAttacks().filter(attack => (
            attack.model === model &&
            attack.impactAt > Date.now() &&
            (!sourceId || attack.sourceId === sourceId)
        )).map(attack => attack.impactAt);
        return impactTimes.length ? Math.min(...impactTimes) : 0;
    }

    function formatClock(timestamp) {
        try {
            return new Date(timestamp).toLocaleTimeString('pt-PT', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
            });
        } catch (_) {
            return new Date(timestamp).toLocaleTimeString();
        }
    }

    async function loadWorldUnitSpeed() {
        if (state.captchaPaused) throw new Error('Automação pausada por verificação/CAPTCHA.');
        if (Number.isFinite(state.unitSpeed) && state.unitSpeed > 0) return state.unitSpeed;
        if (state.unitSpeedPromise) return state.unitSpeedPromise;

        const cached = Number(localStorage.getItem(keys.unitSpeed));
        if (Number.isFinite(cached) && cached > 0) {
            state.unitSpeed = cached;
            return cached;
        }

        state.unitSpeedPromise = (async () => {
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), 8000);
            try {
                const response = await fetch('/interface.php?func=get_config', {
                    credentials: 'same-origin',
                    signal: controller.signal,
                });
                const responseText = await response.text();
                if (responseHasCaptcha(responseText)) {
                    pauseForCaptcha('resposta da configuração do mundo', true);
                    throw new Error('O jogo pediu uma verificação/CAPTCHA.');
                }
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const xml = new DOMParser().parseFromString(responseText, 'text/xml');
                const value = Number(xml.querySelector('unit_speed')?.textContent);
                if (!Number.isFinite(value) || value <= 0) throw new Error('unit_speed inválido');
                state.unitSpeed = value;
                localStorage.setItem(keys.unitSpeed, String(value));
                return value;
            } catch (error) {
                console.warn(`[${APP.shortName}] Velocidade das unidades indisponível; usado o valor seguro 1.`, error);
                state.unitSpeed = 1;
                return 1;
            } finally {
                window.clearTimeout(timer);
                state.unitSpeedPromise = null;
            }
        })();
        return state.unitSpeedPromise;
    }

    function normalizeRoundState(value) {
        const allowed = new Set([
            'start',
            'start_reloading',
            'changing_page',
            'changing_village',
            'farming',
            'breaking_walls',
            'spying',
            'end_reloading',
            'waiting',
        ]);
        const source = value && typeof value === 'object' ? value : {};
        const villages = normalizeVillageIds(source.villages);
        const completedVillages = normalizeVillageIds(source.completedVillages)
            .filter(id => villages.includes(id));
        return {
            number: integerValue(source.number, 1, 1, 1000000),
            phase: allowed.has(source.phase) ? source.phase : 'farming',
            mode: normalizeFarmMode(source.mode),
            farmStatus: typeof source.farmStatus === 'string' ? source.farmStatus.slice(0, 480) : '',
            wallStatus: typeof source.wallStatus === 'string' ? source.wallStatus.slice(0, 200) : '',
            pauseUntil: Math.max(0, Number(source.pauseUntil) || 0),
            farmCompleted: source.farmCompleted === true,
            targets: normalizeRoundTargets(source.targets),
            refusedModels: normalizeRoundRefusedModels(source.refusedModels),
            spy: normalizeRoundSpy(source.spy),
            groupId: /^-?\d+$/.test(String(source.groupId || '')) ? String(source.groupId) : '',
            groupName: String(source.groupName || '').slice(0, 120),
            villages,
            completedVillages,
            currentVillageId: /^\d+$/.test(String(source.currentVillageId || ''))
                ? String(source.currentVillageId)
                : '',
            assistantPage: /^page:\d+$/.test(source.assistantPage) ? source.assistantPage : '',
            exhaustedModels: Array.from(new Set(
                (Array.isArray(source.exhaustedModels) ? source.exhaustedModels : [])
                    .filter(model => ['a', 'b', 'c'].includes(model))
            )),
        };
    }

    function normalizeVillageIds(value) {
        return Array.from(new Set(
            (Array.isArray(value) ? value : [])
                .map(id => String(id || ''))
                .filter(id => /^\d+$/.test(id) && Number(id) > 0)
        )).slice(0, 10000);
    }

    function normalizeRoundSpy(value) {
        const source = value && typeof value === 'object' ? value : {};
        const attempted = {};
        if (source.attempted && typeof source.attempted === 'object' && !Array.isArray(source.attempted)) {
            Object.entries(source.attempted).slice(0, 1000).forEach(([id, result]) => {
                if (/^\d+$/.test(id)) attempted[id] = String(result || 'tentado').slice(0, 40);
            });
        }
        return {
            sent: integerValue(source.sent, 0, 0, 500),
            attempted,
        };
    }

    function normalizeRoundTargets(value) {
        const targets = {};
        if (!value || typeof value !== 'object' || Array.isArray(value)) return targets;

        Object.entries(value).slice(0, 3000).forEach(([targetKey, progress]) => {
            if (!/^(?:village:\d+|coord:\d{1,3}[|]\d{1,3})$/.test(targetKey)) return;
            if (!progress || typeof progress !== 'object') return;
            const model = ['a', 'b', 'c'].includes(progress.model) ? progress.model : '';
            if (!model) return;
            targets[targetKey] = {
                model,
                sent: integerValue(progress.sent, 1, 1, 50),
                lastAt: Math.max(0, Number(progress.lastAt) || 0),
                withoutReport: progress.withoutReport === true,
            };
        });
        return targets;
    }

    function normalizeRoundRefusedModels(value) {
        const targets = {};
        if (!value || typeof value !== 'object' || Array.isArray(value)) return targets;
        for (const [key, refusals] of Object.entries(value)) {
            if (!/^(?:village:\d+|coord:\d{1,3}[|]\d{1,3})$/.test(key) || !refusals || typeof refusals !== 'object') continue;
            const models = ['a', 'b', 'c'].filter(model => typeof refusals[model] === 'string' && refusals[model].trim());
            if (models.length) targets[key] = Object.fromEntries(models.map(model => [model, refusals[model].trim().slice(0, 160)]));
        }
        return targets;
    }

    function normalizeLastSend(value) {
        if (!value || typeof value !== 'object') return null;
        const model = ['a', 'b', 'c'].includes(value.model) ? value.model : '';
        const color = ['blue', 'green', 'yellow', 'red', 'redBlue', 'redYellow'].includes(value.color)
            ? value.color
            : '';
        if (!model) return null;
        return {
            model,
            color,
            targetKey: String(value.targetKey || ''),
            at: Number(value.at) || 0,
        };
    }

    function writeRunState(run) {
        localStorage.setItem(keys.run, JSON.stringify(run));
        renderModelCounts();
        renderGroupRoundStatus(run.round);
        renderWallBreakerStatus(run.round);
        return run;
    }

    function readWorker() {
        try {
            const value = JSON.parse(localStorage.getItem(keys.worker) || 'null');
            return value && value.world === world ? value : null;
        } catch (_) {
            return null;
        }
    }

    function readWorkerOpening() {
        try {
            const value = JSON.parse(localStorage.getItem(keys.workerOpening) || 'null');
            return value && value.world === world ? value : null;
        } catch (_) {
            return null;
        }
    }

    function isFreshWorkerOpening(opening) {
        return Boolean(
            opening &&
            opening.version === APP.version &&
            Number.isFinite(Number(opening.openedAt)) &&
            Date.now() - Number(opening.openedAt) < APP.workerLaunchGraceMs
        );
    }

    function claimWorkerOpening(url) {
        const current = readWorkerOpening();
        if (isFreshWorkerOpening(current)) return current.tabId === tabId;

        const opening = {
            tabId,
            world,
            version: APP.version,
            url: String(url || ''),
            openedAt: Date.now(),
            kind: 'open',
        };
        localStorage.setItem(keys.workerOpening, JSON.stringify(opening));
        return readWorkerOpening()?.tabId === tabId;
    }

    function markWorkerNavigation(url) {
        if (!isManagedWorker()) return;
        localStorage.setItem(keys.workerOpening, JSON.stringify({
            tabId,
            world,
            version: APP.version,
            url: String(url || ''),
            openedAt: Date.now(),
            kind: 'navigation',
        }));
    }

    function isFreshWorkerNavigation(opening) {
        return isFreshWorkerOpening(opening) && opening.kind === 'navigation';
    }

    function clearWorkerOpening(onlyOwned = true) {
        const current = readWorkerOpening();
        if (!current || !onlyOwned || current.tabId === tabId) {
            localStorage.removeItem(keys.workerOpening);
        }
    }

    function isFreshWorker(worker) {
        return Boolean(
            worker &&
            worker.version === APP.version &&
            Number.isFinite(Number(worker.updatedAt)) &&
            Date.now() - Number(worker.updatedAt) < APP.workerFreshMs
        );
    }

    function isEnabled() {
        return localStorage.getItem(keys.enabled) === '1';
    }

    function isManagedWorker() {
        try {
            const url = new URL(window.location.href);
            const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
            return window.name === workerWindowName ||
                url.searchParams.get(workerUrlParameter) === '1' ||
                hash.get(workerUrlParameter) === '1';
        } catch (_) {
            return window.name === workerWindowName;
        }
    }

    function getOperatingFarmMode() {
        const selected = state.settings?.farm?.mode || DEFAULT_SETTINGS.farm.mode;
        const round = isEnabled() ? readRunState()?.round : null;
        return round && round.phase !== 'start' && round.phase !== 'waiting' ? round.mode : selected;
    }

    function isAssistantFarmPage() {
        const url = new URL(window.location.href);
        return url.searchParams.get('screen') === 'am_farm';
    }

    function isFarmSettingsPage() {
        return isAssistantFarmPage() || isFarmPage('rally') || getCurrentGameScreen() === 'map';
    }

    function getCurrentGameScreen(url = new URL(window.location.href)) {
        return String(window.game_data?.screen || url.searchParams.get('screen') || '').toLowerCase();
    }

    function isFarmPage(farmMode = getOperatingFarmMode()) {
        if (farmMode === 'assistant') return isAssistantFarmPage();
        const url = new URL(window.location.href);
        const mode = url.searchParams.get('mode');
        return getCurrentGameScreen(url) === FARM_SCREENS.rally &&
            (!mode || mode === 'command') && !url.searchParams.has('try');
    }

    function getWorld() {
        const gameWorld = String(window.game_data?.world || '').trim();
        const hostWorld = String(window.location.hostname.split('.')[0] || '').trim();
        return sanitizeKey(gameWorld || hostWorld || window.location.hostname || 'unknown-world');
    }

    function getVillageId() {
        const gameVillage = Number(window.game_data?.village?.id || 0);
        if (gameVillage > 0) return String(gameVillage);
        return new URL(window.location.href).searchParams.get('village') || '';
    }

    function sanitizeKey(value) {
        return String(value).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 80) || 'unknown-world';
    }

    function defaultModel(enabled) {
        return {
            enabled,
            units: normalizeFarmUnits(),
            wall: { enabled: false, max: 20 },
            distance: { enabled: false, max: 50 },
            maxAttacks: { enabled: false, max: 100 },
            sameVillage: { enabled: false, max: 2 },
            loot: { full: true, partial: true },
            reports: {
                blue: true,
                green: true,
                yellow: false,
                red: false,
                redBlue: false,
                redYellow: false,
            },
        };
    }

    function loadSettings() {
        try {
            return normalizeSettings(JSON.parse(localStorage.getItem(keys.settings) || 'null'));
        } catch (error) {
            console.warn(`[${APP.shortName}] Definições inválidas; foram usadas as predefinições.`, error);
            return normalizeSettings(null);
        }
    }

    function normalizeSettings(value) {
        const source = value && typeof value === 'object' ? value : {};
        const models = {};
        const generalSource = source.general || {};
        const farmSource = source.farm || {};
        const spySource = source.spy || {};
        const wallBreakerSource = source.wallBreaker || {};

        ['a', 'b', 'c'].forEach(modelKey => {
            const fallback = DEFAULT_SETTINGS.models[modelKey];
            const model = source.models?.[modelKey] || {};
            models[modelKey] = {
                enabled: booleanValue(model.enabled, fallback.enabled),
                units: normalizeFarmUnits(model.units),
                wall: {
                    enabled: booleanValue(model.wall?.enabled, fallback.wall.enabled),
                    max: integerValue(model.wall?.max, fallback.wall.max, 0, 20),
                },
                distance: {
                    enabled: booleanValue(model.distance?.enabled, fallback.distance.enabled),
                    max: integerValue(model.distance?.max, fallback.distance.max, 0, 999),
                },
                maxAttacks: {
                    enabled: booleanValue(model.maxAttacks?.enabled, fallback.maxAttacks.enabled),
                    max: integerValue(model.maxAttacks?.max, fallback.maxAttacks.max, 1, 10000),
                },
                sameVillage: {
                    enabled: booleanValue(model.sameVillage?.enabled, fallback.sameVillage.enabled),
                    max: integerValue(model.sameVillage?.max, fallback.sameVillage.max, 1, 50),
                },
                loot: {
                    full: booleanValue(model.loot?.full, fallback.loot.full),
                    partial: booleanValue(model.loot?.partial, fallback.loot.partial),
                },
                reports: {
                    blue: booleanValue(model.reports?.blue, fallback.reports.blue),
                    green: booleanValue(model.reports?.green, fallback.reports.green),
                    yellow: booleanValue(model.reports?.yellow, fallback.reports.yellow),
                    red: booleanValue(model.reports?.red, fallback.reports.red),
                    redBlue: booleanValue(model.reports?.redBlue, fallback.reports.redBlue),
                    redYellow: booleanValue(model.reports?.redYellow, fallback.reports.redYellow),
                },
            };
        });

        return {
            schema: 16,
            general: {
                attackIntervalMs: integerValue(
                    generalSource.attackIntervalMs,
                    DEFAULT_SETTINGS.general.attackIntervalMs,
                    APP.minAttackMs,
                    60000
                ),
                roundPauseSeconds: integerValue(
                    generalSource.roundPauseSeconds,
                    DEFAULT_SETTINGS.general.roundPauseSeconds,
                    1,
                    86400
                ),
            },
            farm: {
                mode: normalizeFarmMode(farmSource.mode),
                radius: integerValue(farmSource.radius ?? DEFAULT_SETTINGS.farm.radius, DEFAULT_SETTINGS.farm.radius, 1, 999),
                groupId: /^-?\d+$/.test(String(farmSource.groupId ?? '0'))
                    ? String(farmSource.groupId ?? '0')
                    : DEFAULT_SETTINGS.farm.groupId,
            },
            models,
            wallBreaker: {
                enabled: booleanValue(wallBreakerSource.enabled, DEFAULT_SETTINGS.wallBreaker.enabled),
                radius: integerValue(wallBreakerSource.radius, DEFAULT_SETTINGS.wallBreaker.radius, 1, 200),
                profile: ['offensive', 'defensive'].includes(wallBreakerSource.profile)
                    ? wallBreakerSource.profile : DEFAULT_SETTINGS.wallBreaker.profile,
                siege: ['ram', 'catapult', 'both'].includes(wallBreakerSource.siege)
                    ? wallBreakerSource.siege : DEFAULT_SETTINGS.wallBreaker.siege,
            },
            spy: {
                enabled: booleanValue(spySource.enabled, DEFAULT_SETTINGS.spy.enabled),
                scoutsPerVillage: integerValue(
                    spySource.scoutsPerVillage,
                    DEFAULT_SETTINGS.spy.scoutsPerVillage,
                    1,
                    100
                ),
                lightPerVillage: integerValue(
                    spySource.lightPerVillage,
                    DEFAULT_SETTINGS.spy.lightPerVillage,
                    0,
                    1000000
                ),
                radius: integerValue(spySource.radius, DEFAULT_SETTINGS.spy.radius, 1, 200),
                maxAttacks: integerValue(
                    spySource.maxAttacks ?? spySource.maxPerRound,
                    DEFAULT_SETTINGS.spy.maxAttacks,
                    1,
                    500
                ),
                intervalMs: integerValue(
                    spySource.intervalMs,
                    DEFAULT_SETTINGS.spy.intervalMs,
                    APP.minAttackMs,
                    60000
                ),
            },
        };
    }

    function normalizeFarmMode(value) {
        return typeof value === 'string' && Object.hasOwn(FARM_MODES, value) ? value : DEFAULT_SETTINGS.farm.mode;
    }

    function normalizeFarmUnits(value) {
        return Object.fromEntries(Object.keys(FARM_UNITS).map(unit => (
            [unit, integerValue(value?.[unit], 0, 0, 1000000)]
        )));
    }

    function booleanValue(value, fallback) {
        return typeof value === 'boolean' ? value : fallback;
    }

    function integerValue(value, fallback, min, max) {
        const number = Number(value);
        if (!Number.isFinite(number)) return fallback;
        return Math.min(max, Math.max(min, Math.round(number)));
    }

    function getByPath(object, path) {
        return String(path).split('.').reduce((value, key) => value?.[key], object);
    }

    function setByPath(object, path, value) {
        const parts = String(path).split('.');
        const last = parts.pop();
        const target = parts.reduce((parent, key) => {
            if (!parent[key] || typeof parent[key] !== 'object') parent[key] = {};
            return parent[key];
        }, object);
        target[last] = value;
    }

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function makeId() {
        if (window.crypto?.randomUUID) return window.crypto.randomUUID();
        return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    }

    function notify(type, message) {
        const ui = window.UI;
        if (type === 'error' && typeof ui?.ErrorMessage === 'function') {
            ui.ErrorMessage(message, 5000);
            return;
        }
        if (type === 'success' && typeof ui?.SuccessMessage === 'function') {
            ui.SuccessMessage(message, 3500);
            return;
        }
        console[type === 'error' ? 'error' : 'info'](`[${APP.shortName}] ${message}`);
    }

    function destroy() {
        if (state.destroyed) return;
        state.destroyed = true;
        state.captchaObserver?.disconnect();
        state.captchaObserver = null;
        window.clearInterval(state.monitorTimer);
        window.clearInterval(state.settingsTimerInterval);
        window.clearTimeout(state.savedTimer);
        window.clearTimeout(state.captchaCheckTimer);
        window.clearTimeout(state.captchaResumeTimer);
        window.clearTimeout(state.captchaReloadTimer);
        stopBackgroundClock();
        stopWorker();
    }

    function ready(callback) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', callback, { once: true });
        } else {
            callback();
        }
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
})(
    typeof unsafeWindow !== 'undefined' ? unsafeWindow : window,
    typeof window.close === 'function' ? window.close.bind(window) : null
);
