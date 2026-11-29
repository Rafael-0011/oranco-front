import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Reports } from './reports';
import { ReportService } from '@shared';

describe('Reports', () => {
  let component: Reports;
  let fixture: ComponentFixture<Reports>;
  let mockReportService: { generateReport: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockReportService = {
      generateReport: vi.fn(() => of(new Blob(['%PDF'], { type: 'application/pdf' })))
    };

    await TestBed.configureTestingModule({
      imports: [Reports],
      providers: [
        provideHttpClient(),
        MessageService,
        { provide: ReportService, useValue: mockReportService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Reports);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create the reports page', () => {
    expect(component).toBeTruthy();
  });

  it('should have at least one report card', () => {
    expect(component.reportCards.length).toBeGreaterThan(0);
  });

  it('should open period dialog when openReport is called', () => {
    expect(component.periodDialogVisible()).toBe(false);
    component.openReport(component.reportCards[0]);
    expect(component.periodDialogVisible()).toBe(true);
  });

  it('should NOT call generateReport if form is invalid', () => {
    component.generateReport();
    expect(mockReportService.generateReport).not.toHaveBeenCalled();
  });
});
