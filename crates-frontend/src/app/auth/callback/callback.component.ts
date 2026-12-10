import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'crate-callback',
  templateUrl: './callback.component.html',
  styleUrls: ['./callback.component.scss']
})
export class CallbackComponent implements OnInit {
  constructor(private activatedRoute: ActivatedRoute,
              private authService: AuthService,
              private router: Router) {
  }

  ngOnInit(): void {
    const token = this.activatedRoute.snapshot.queryParams['token'];
    if (!token) {
      this.router.navigate(['/auth', 'login']);
      return;
    }
    // AuthService now dispatches loginSuccess action which triggers loadUser via effects
    this.authService.setToken(token);
    const returnUrl = sessionStorage.getItem('crates-login-return-url');
    sessionStorage.removeItem('crates-login-return-url');
    const target = returnUrl?.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/library';
    this.router.navigateByUrl(target, { replaceUrl: true });
  }
}
