import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { AppModule } from './app/app.module';
import { environment } from './environments/environment';

// The demo is served from its own origin. Bootstrap a fresh demo session
// unless the visitor explicitly opens the existing login or callback screen.
if (!window.location.pathname.startsWith('/auth/')) {
  localStorage.setItem(environment.authStorageKey, 'crates-demo-session');
}

platformBrowserDynamic().bootstrapModule(AppModule)
  .catch(error => console.error(error));
