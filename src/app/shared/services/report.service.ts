import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env';
import { ReportioReqDTO } from '@core';

@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /**
   * Chama POST / para gerar um relatório no backend.
   * O backend retorna um PDF como blob.
   */
  generateReport(body: ReportioReqDTO): Observable<Blob> {
    return this.http.post(`${this.baseUrl}/report/periodo`, body, { responseType: 'blob' });
  }
}
