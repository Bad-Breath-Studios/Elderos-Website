/* ============================================================
   ELDEROS STAFF PANEL - ROUTER
   ============================================================ */
console.log('[Router] Loading router.js...');

const Router = {
    currentPage: 'dashboard',
    pages: [
        'dashboard', 'players',
        'reports', 'bans', 'mutes', 'timeouts',
        'staff-logs', 'player-logs', 'trade-logs', 'referrals', 'ad-sources', 'groups', 'market', 'chat-logs',
        'news', 'events',
        'worlds-overview', 'worlds-commands', 'switches', 'eli', 'tickets', 'mgen',
        'field-config', 'store-config', 'system-logs', 'vote-config',
        'ashpire-revenue', 'ashpire-controls', 'hub-config', 'worlds-config'
    ],

    /**
     * Initialize router
     */
    init() {
        // Handle initial route from hash (strip query params for page matching)
        const hash = window.location.hash.slice(1);
        const page = hash.split('?')[0];
        if (page && this.pages.includes(page)) {
            this.navigate(page, false);
        }

        // Listen for hash changes
        window.addEventListener('hashchange', () => {
            const hash = window.location.hash.slice(1);
            const page = hash.split('?')[0];
            if (page && this.pages.includes(page)) {
                this.navigate(page, false);
            }
        });

        // Listen for popstate (back/forward)
        window.addEventListener('popstate', (e) => {
            if (e.state && e.state.page) {
                this.navigate(e.state.page, false);
            }
        });
    },

    /**
     * Navigate to a page
     */
    navigate(page, updateHistory = true) {
        // ALWAYS hide player view first (it's outside the normal page flow)
        const playerViewContainer = document.getElementById('player-view-container');
        if (playerViewContainer && !playerViewContainer.classList.contains('hidden')) {
            playerViewContainer.classList.add('hidden');
            document.body.classList.remove('player-view-edit-mode');
        }

        if (!this.pages.includes(page)) {
            console.warn(`Unknown page: ${page}`);
            return;
        }

        // Notify current page it's being left
        if (this.currentPage === 'dashboard' && typeof Widgets !== 'undefined') {
            Widgets.onPageLeave();
        }
        if (this.currentPage === 'worlds-overview' && typeof Worlds !== 'undefined') {
            Worlds.onPageLeave();
        }
        if (this.currentPage === 'worlds-commands' && typeof Commands !== 'undefined') {
            Commands.onPageLeave();
        }
        if (this.currentPage === 'staff-logs' && typeof StaffLogs !== 'undefined') {
            StaffLogs.onPageLeave();
        }
        if (this.currentPage === 'bans' && typeof Bans !== 'undefined') {
            Bans.onPageLeave();
        }
        if (this.currentPage === 'mutes' && typeof Mutes !== 'undefined') {
            Mutes.onPageLeave();
        }
        if (this.currentPage === 'timeouts' && typeof Timeouts !== 'undefined') {
            Timeouts.onPageLeave();
        }
        if (this.currentPage === 'player-logs' && typeof PlayerLogs !== 'undefined') {
            PlayerLogs.onPageLeave();
        }
        if (this.currentPage === 'trade-logs' && typeof TradeLogs !== 'undefined') {
            TradeLogs.onPageLeave();
        }
        if (this.currentPage === 'ad-sources' && typeof AdSources !== 'undefined') {
            AdSources.onPageLeave();
        }
        if (this.currentPage === 'referrals' && typeof Referrals !== 'undefined') {
            Referrals.onPageLeave();
        }
        if (this.currentPage === 'groups' && typeof Groups !== 'undefined') {
            Groups.onPageLeave();
        }
        if (this.currentPage === 'switches' && typeof Switches !== 'undefined') {
            Switches.onPageLeave();
        }
        if (this.currentPage === 'reports' && typeof Reports !== 'undefined') {
            Reports.onPageLeave();
        }
        if (this.currentPage === 'tickets' && typeof Tickets !== 'undefined') {
            Tickets.onPageLeave();
        }
        if (this.currentPage === 'mgen' && typeof Mgen !== 'undefined') {
            Mgen.onPageLeave();
        }
        if (this.currentPage === 'eli' && typeof Eli !== 'undefined') {
            Eli.onPageLeave();
        }
        if (this.currentPage === 'market' && typeof Market !== 'undefined') {
            Market.onPageLeave();
        }
        if (this.currentPage === 'chat-logs' && typeof ChatLogs !== 'undefined') {
            ChatLogs.onPageLeave();
        }
        if (this.currentPage === 'system-logs' && typeof SystemLogs !== 'undefined') {
            SystemLogs.onPageLeave();
        }
        if (this.currentPage === 'ashpire-controls' && typeof AshpireControls !== 'undefined') {
            AshpireControls.onPageLeave();
        }
        if (this.currentPage === 'store-config' && typeof StoreConfig !== 'undefined') {
            StoreConfig.onPageLeave();
        }
        if (this.currentPage === 'hub-config' && typeof HubConfig !== 'undefined') {
            HubConfig.onPageLeave();
        }
        if (this.currentPage === 'worlds-config' && typeof WorldsConfig !== 'undefined') {
            WorldsConfig.onPageLeave();
        }
        if (this.currentPage === 'vote-config' && typeof VoteConfigEditor !== 'undefined') {
            VoteConfigEditor.onPageLeave();
        }
        if (this.currentPage === 'ashpire-revenue' && typeof AshpireRevenue !== 'undefined') {
            AshpireRevenue.onPageLeave();
        }
        if (this.currentPage === 'events' && typeof Events !== 'undefined') {
            Events.onPageLeave();
        }

        // Hide all pages
        document.querySelectorAll('.page').forEach(p => {
            p.classList.add('hidden');
        });

        // Show target page
        const targetPage = document.getElementById(`page-${page}`);
        if (targetPage) {
            targetPage.classList.remove('hidden');
            targetPage.classList.add('animate-fade-in');
        }

        // Update navigation
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.dataset.page === page);
        });

        // Update page title
        const titles = {
            dashboard: 'Dashboard',
            players: 'Players',
            reports: 'Reports',
            bans: 'Ban Management',
            mutes: 'Mute Management',
            timeouts: 'Timeouts',
            'staff-logs': 'Staff Logs',
            'player-logs': 'Player Logs',
            'trade-logs': 'Trades',
            referrals: 'Referrals',
            'ad-sources': 'Advert links',
            market: 'Marketplace',
            'chat-logs': 'Chat Logs',
            news: 'News Management',
            events: 'Event Scheduler',
            'worlds-overview': 'Worlds Overview',
            'worlds-commands': 'Game Commands',
            groups: 'Groups',
            switches: 'Switches',
            eli: "Eldric's questions",
            tickets: 'Discord tickets',
            mgen: 'MGEN access',
            'field-config': 'Field Configuration',
            'store-config': 'Store Configuration',
            'hub-config': 'Hub Configuration',
            'worlds-config': 'Worlds Configuration',
            'system-logs': 'System Logs',
            'vote-config': 'Vote Configuration',
            'ashpire-revenue': 'Revenue Dashboard',
            'ashpire-controls': 'Hub Controls'
        };
        document.getElementById('pageTitle').textContent = titles[page] || page;

        // Update history
        if (updateHistory) {
            window.history.pushState({ page }, '', `#${page}`);
        }

        // Fire page change event
        this.currentPage = page;
        this.onPageChange(page);
    },

    /**
     * Handle page change
     */
    onPageChange(page) {
        // Trigger page-specific initialization
        switch (page) {
            case 'dashboard':
                if (typeof Widgets !== 'undefined') {
                    Widgets.onPageLoad();
                }
                break;
            case 'players':
                Players.onPageLoad();
                break;
            case 'reports':
                if (typeof Reports !== 'undefined') { Reports.onPageLoad(); }
                break;
            case 'news':
                News.onPageLoad();
                break;
            case 'field-config':
                if (typeof FieldConfig !== 'undefined') {
                    FieldConfig.onPageLoad();
                }
                break;
            case 'worlds-overview':
                if (typeof Worlds !== 'undefined') { Worlds.onPageLoad(); }
                break;
            case 'worlds-commands':
                if (typeof Commands !== 'undefined') { Commands.onPageLoad(); }
                break;
            case 'staff-logs':
                if (typeof StaffLogs !== 'undefined') { StaffLogs.onPageLoad(); }
                break;
            case 'bans':
                if (typeof Bans !== 'undefined') { Bans.onPageLoad(); }
                break;
            case 'mutes':
                if (typeof Mutes !== 'undefined') { Mutes.onPageLoad(); }
                break;
            case 'timeouts':
                if (typeof Timeouts !== 'undefined') { Timeouts.onPageLoad(); }
                break;
            case 'player-logs':
                if (typeof PlayerLogs !== 'undefined') { PlayerLogs.onPageLoad(); }
                break;
            case 'groups':
                if (typeof Groups !== 'undefined') { Groups.onPageLoad(); }
                break;
            case 'switches':
                if (typeof Switches !== 'undefined') { Switches.onPageLoad(); }
                break;
            case 'tickets':
                if (typeof Tickets !== 'undefined') { Tickets.onPageLoad(); }
                break;
            case 'mgen':
                if (typeof Mgen !== 'undefined') { Mgen.onPageLoad(); }
                break;
            case 'eli':
                if (typeof Eli !== 'undefined') { Eli.onPageLoad(); }
                break;
            case 'market':
                if (typeof Market !== 'undefined') { Market.onPageLoad(); }
                break;
            case 'trade-logs':
                if (typeof TradeLogs !== 'undefined') { TradeLogs.onPageLoad(); }
                break;
            case 'ad-sources':
                if (typeof AdSources !== 'undefined') { AdSources.onPageLoad(); }
                break;
            case 'referrals':
                if (typeof Referrals !== 'undefined') { Referrals.onPageLoad(); }
                break;
            case 'chat-logs':
                if (typeof ChatLogs !== 'undefined') { ChatLogs.onPageLoad(); }
                break;
            case 'system-logs':
                if (typeof SystemLogs !== 'undefined') { SystemLogs.onPageLoad(); }
                break;
            case 'ashpire-controls':
                if (typeof AshpireControls !== 'undefined') { AshpireControls.onPageLoad(); }
                break;
            case 'store-config':
                if (typeof StoreConfig !== 'undefined') { StoreConfig.onPageLoad(); }
                break;
            case 'hub-config':
                if (typeof HubConfig !== 'undefined') { HubConfig.onPageLoad(); }
                break;
            case 'worlds-config':
                if (typeof WorldsConfig !== 'undefined') { WorldsConfig.onPageLoad(); }
                break;
            case 'vote-config':
                if (typeof VoteConfigEditor !== 'undefined') { VoteConfigEditor.onPageLoad(); }
                break;
            case 'events':
                if (typeof Events !== 'undefined') { Events.onPageLoad(); }
                break;
            case 'ashpire-revenue':
                if (typeof AshpireRevenue !== 'undefined') { AshpireRevenue.onPageLoad(); }
                break;
        }

        // Dispatch custom event
        window.dispatchEvent(new CustomEvent('pagechange', { detail: { page } }));
    },

    /**
     * Get current page
     */
    getCurrentPage() {
        return this.currentPage;
    },

    /**
     * Navigate to a page with query parameters (e.g. for pre-filling filters)
     * @param {string} page - Page name
     * @param {Object} params - Key-value pairs for query string
     */
    navigateWithParams(page, params) {
        if (!this.pages.includes(page)) {
            console.warn(`Unknown page: ${page}`);
            return;
        }

        const query = Object.entries(params)
            .filter(([, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
            .join('&');

        // Set hash with query params — the page's onPageLoad will parse them
        window.location.hash = query ? `#${page}?${query}` : `#${page}`;

        // If already on this page, the hashchange won't fire for same-page navigation
        // so manually trigger navigate
        if (this.currentPage === page) {
            this.navigate(page, false);
        }
    },

    /**
     * Check if on specific page
     */
    isOnPage(page) {
        return this.currentPage === page;
    }
};

// Export for module usage
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Router;
}
