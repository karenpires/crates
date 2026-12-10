import { Injectable, OnDestroy } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter, Subject, takeUntil, Observable, BehaviorSubject } from 'rxjs';
import { Store } from '@ngrx/store';
import { State } from '../../store/reducers';
import { selectCurrentNavigationContext } from '../store/selectors/navigation.selectors';
import { NavigationContext } from '../store/actions/navigation.actions';

export enum Tab {
  Crates = 'CRATES',
  Library = 'LIBRARY',
  Profile = 'PROFILE'
}

export interface TabConfig {
  id: Tab;
  label: string;
  route: string;
  icon: string;
  context: NavigationContext;
  showOnMobile: boolean;
  showOnDesktop: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class NavigationService implements OnDestroy {
  
  private destroy$ = new Subject<boolean>();
  private currentTab$ = new BehaviorSubject<Tab | undefined>(undefined);
  
  currentNavigationContext$: Observable<NavigationContext | null>;
  
  // Tab configuration - single source of truth
  readonly tabs: TabConfig[] = [
    {
      id: Tab.Library,
      label: 'Library',
      route: '/library',
      icon: 'bi-disc',
      context: 'library',
      showOnMobile: true,
      showOnDesktop: true
    },
    {
      id: Tab.Crates,
      label: 'Crates',
      route: '/crate/list',
      icon: 'bi-box-seam',
      context: 'crates',
      showOnMobile: true,
      showOnDesktop: true
    },
    {
      id: Tab.Profile,
      label: 'Profile',
      route: '/user/profile/settings',
      icon: 'bi-person',
      context: 'profile',
      showOnMobile: true,
      showOnDesktop: false // Profile handled differently on desktop
    }
  ];

  constructor(
    private router: Router,
    private store: Store<State>
  ) {
    this.currentNavigationContext$ = this.store.select(selectCurrentNavigationContext);
    
    // Initialize tab tracking
    this.initializeTabTracking();
  }

  ngOnDestroy(): void {
    this.destroy$.next(true);
    this.destroy$.unsubscribe();
  }

  /**
   * Get current tab as observable
   */
  getCurrentTab$(): Observable<Tab | undefined> {
    return this.currentTab$.asObservable();
  }

  /**
   * Get current tab synchronously
   */
  getCurrentTab(): Tab | undefined {
    return this.currentTab$.value;
  }

  /**
   * Navigate to a specific tab
   */
  navigateToTab(tab: Tab): void {
    const tabConfig = this.getTabConfig(tab);
    if (tabConfig) {
      this.router.navigate([tabConfig.route]);
    }
  }

  /**
   * Check if a route is currently active
   */
  isRouteActive(route: string): boolean {
    return this.router.url.startsWith(route);
  }

  /**
   * Check if a tab is currently active
   */
  isTabActive(tab: Tab): boolean {
    return this.getCurrentTab() === tab;
  }

  /**
   * Get tab configuration by tab ID
   */
  getTabConfig(tab: Tab): TabConfig | undefined {
    return this.tabs.find(t => t.id === tab);
  }

  /**
   * Get tabs filtered by platform (mobile/desktop)
   */
  getTabsForMobile(): TabConfig[] {
    return this.tabs.filter(tab => tab.showOnMobile);
  }

  getTabsForDesktop(): TabConfig[] {
    return this.tabs.filter(tab => tab.showOnDesktop);
  }

  /**
   * Initialize tab tracking based on context and URL changes
   */
  private initializeTabTracking(): void {
    // Subscribe to navigation context changes - context takes priority
    this.currentNavigationContext$.pipe(
      takeUntil(this.destroy$)
    ).subscribe(context => {
      if (context) {
        this.updateCurrentTabFromContext(context);
      } else {
        // No context set, fall back to URL
        this.updateCurrentTabFromUrl();
      }
    });

    // Also listen to router events for direct navigation
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntil(this.destroy$)
    ).subscribe(() => {
      // Set initial tab on page load/refresh
      this.updateCurrentTabFromUrl();
    });
  }

  /**
   * Update current tab based on navigation context
   */
  private updateCurrentTabFromContext(context: NavigationContext): void {
    const tabConfig = this.tabs.find(tab => tab.context === context);
    if (tabConfig) {
      this.currentTab$.next(tabConfig.id);
    }
  }

  /**
   * Update current tab based on current URL (fallback method)
   */
  private updateCurrentTabFromUrl(): void {
    const segments = this.router.routerState.snapshot.url.split('/');
    const url = this.router.routerState.snapshot.url;

    if (segments.includes('crate')) {
      this.currentTab$.next(Tab.Crates);
    } else if (segments.includes('library')) {
      this.currentTab$.next(Tab.Library);
    } else if (url.includes('/user/profile/settings')) {
      this.currentTab$.next(Tab.Profile);
    } else {
      this.currentTab$.next(undefined);
    }
  }
}