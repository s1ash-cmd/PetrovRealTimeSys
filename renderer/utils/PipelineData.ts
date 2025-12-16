export class PipelineData {
  D: number;      // Внешний диаметр (м)
  wall: number;   // Толщина стенки (м)
  d: number;      // Внутренний диаметр (м)
  delta: number;  // Абсолютная шероховатость (м)
  x0: number;     // Начальная координата (м)
  xN: number;     // Конечная координата (м)
  L: number;      // Длина трубопровода (м)
  epsilon: number;// Относительная шероховатость

  rho20: number;  // Плотность при 20°C (кг/м³)
  nu20: number;   // Кинематическая вязкость при 20°C (м²/с)
  nu50: number;   // Кинематическая вязкость при 50°C (м²/с)
  c: number;      // Скорость звука в нефти (м/с)

  Pn: number;     // Давление в начале (Па)
  Pk: number;     // Давление в конце (Па)
  T: number;      // Рабочая температура (K)

  e: number;      // Коэффициент температурного расширения (1/°C)
  g: number;      // Ускорение свободного падения (м/с²)
  accuracy: number; // Точность
  k_local: number;  // Коэффициент местных сопротивлений (1.02-1.05)

  N_segments: number; //Количество сегментов
  Nt_max: number; //Максимальное число шагов по времени
  friction_formula: number; //Формула трения

  constructor() {
    this.D = 630e-3;
    this.wall = 8e-3;

    this.d = this.D - 2 * this.wall;
    this.delta = 0.18e-3;
    this.x0 = 0;
    this.xN = 106.6e3;
    this.L = this.xN - this.x0;
    this.epsilon = this.delta / this.d;

    this.rho20 = 842.40;
    this.nu20 = 25e-6;
    this.nu50 = 4.20e-6;
    this.c = 1000;

    this.Pn = 5.48 * 1e6;
    this.Pk = 0.92 * 1e6;
    this.T = 5.8 + 273.15;

    this.e = this.getExpCoef(this.rho20);
    this.g = 9.81;
    this.accuracy = 1e-6;
    this.k_local = 1.0;

    this.N_segments = 108;
    this.Nt_max = 10000;
    this.friction_formula = 0;
  }

  getExpCoef(rho: number): number {
    if (rho >= 720 && rho <= 739) return 0.001183;
    if (rho >= 740 && rho <= 759) return 0.001118;
    if (rho >= 760 && rho <= 779) return 0.001054;
    if (rho >= 780 && rho <= 799) return 0.000995;
    if (rho >= 800 && rho <= 819) return 0.000937;
    if (rho >= 820 && rho <= 839) return 0.000882;
    if (rho >= 840 && rho <= 859) return 0.000831;
    if (rho >= 860 && rho <= 879) return 0.000782;
    if (rho >= 880 && rho <= 899) return 0.000734;
    if (rho >= 900 && rho <= 919) return 0.000688;
    if (rho >= 920 && rho <= 939) return 0.000645;

    return 0.000831;
  }
}
