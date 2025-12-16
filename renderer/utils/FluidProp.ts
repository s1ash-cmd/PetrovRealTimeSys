import { PipelineData } from './PipelineData';

export class FluidProp {
  rho: number; // Плотность нефти при заданной температуре (кг/м³)
  k: number;   // Коэффициент термовязкограммы (1/K)
  nu: number;  // Кинематическая вязкость при заданной температуре (м²/с)
  mu: number;  // Динамическая вязкость (Па·с)

  constructor(data: PipelineData) {
    this.calculate_properties(data);
  }

  calculate_properties(data: PipelineData) {
    // Плотность нефти при заданной температуре
    this.rho = data.rho20 * (1 + data.e * (20 - (data.T - 273.15)));

    // Коэффициент термовязкограммы (1/K)
    const T1 = 20 + 273.15;
    const T2 = 50 + 273.15;
    this.k = (1 / (T2 - T1)) * Math.log(data.nu20 / data.nu50);

    // Кинематическая вязкость при заданной температуре
    this.nu = data.nu20 * Math.exp(-this.k * (data.T - T1));

    // Динамическая вязкость
    this.mu = this.nu * this.rho;
  }
}
