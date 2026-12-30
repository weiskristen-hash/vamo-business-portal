import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PwaService } from './core/services/pwa.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: '<router-outlet></router-outlet>',
})
export class App implements OnInit {
  private readonly pwaService = inject(PwaService);
  protected readonly title = signal('VAMO Business Portal');

  ngOnInit(): void {
    this.pwaService.initialize();
  }
}
