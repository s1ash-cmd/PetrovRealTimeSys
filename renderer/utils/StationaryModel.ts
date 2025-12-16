import { FluidProp } from './FluidProp';
import { FrictionCalc } from './FrictionCalc';
import { PipelineData } from './PipelineData';

export interface StationaryResults {
  x: number[];
  P: number[];
  v: number[];
  v_result: number;
  Re: number;
  lam: number;
  iterations: number;
  rho: number;
  nu: number;
  dx: number;
  dt: number;
  N: number;
}

export class StationaryModel {
  data: PipelineData;
  fluid: FluidProp;

  x: number[] | null = null;
  P: number[] | null = null;
  v: number[] | null = null;
  v_result: number | null = null;
  Re: number | null = null;
  lam: number | null = null;
  iterations: number = 0;
  dx: number | null = null;
  dt: number | null = null;
  N: number | null = null;

  constructor(data: PipelineData, fluid: FluidProp) {
    this.data = data;
    this.fluid = fluid;
  }

  create_grid(): number[] {
    this.N = this.data.N_segments;
    this.dx = this.data.L / this.N;

    this.x = [];
    for (let i = 0; i <= this.N; i++) {
      this.x.push(this.data.x0 + i * this.dx);
    }

    // dt из условия Куранта (Co = 1)
    this.dt = this.dx / this.data.c;

    return this.x;
  }

  calculate_velocity(): number {
    const d = this.data.d;
    const L = this.data.L;
    const epsilon = this.data.epsilon;
    const rho = this.fluid.rho;
    const nu = this.fluid.nu;
    const g = this.data.g;
    const Pn = this.data.Pn;
    const Pk = this.data.Pk;
    const k_local = this.data.k_local;
    const formula = this.data.friction_formula;

    // Внутренняя функция невязки Бернулли
    const f_bernoulli = (v: number): number => {
      if (v <= 0) {
        return -1e10;
      }
      const Re = (v * d) / nu;
      const lam = FrictionCalc.calculate(Re, epsilon, formula);

      const H_pressure = (Pn - Pk) / (rho * g);
      const H_friction = k_local * lam * (L / d) * Math.pow(v, 2) / (2 * g);

      return H_pressure - H_friction;
    };

    let a = 0.1;
    let b = 10.0;
    this.iterations = 0;

    // Расширяем интервал поиска, если корень не внутри
    if (f_bernoulli(a) * f_bernoulli(b) > 0) {
      b = 20.0;
      if (f_bernoulli(a) * f_bernoulli(b) > 0) {
        throw new Error("Не удалось найти корень: интервал [a, b] не содержит смены знака функции.");
      }
    }

    while ((b - a) > this.data.accuracy) {
      this.iterations++;
      const v_mid = (a + b) / 2;
      if (f_bernoulli(a) * f_bernoulli(v_mid) < 0) {
        b = v_mid;
      } else {
        a = v_mid;
      }
      if (this.iterations > 1000) {
        console.warn("Превышено максимальное число итераций");
        break;
      }
    }

    this.v_result = (a + b) / 2;
    this.Re = (this.v_result * d) / nu;
    this.lam = FrictionCalc.calculate(this.Re, epsilon, formula);

    return this.v_result;
  }

  calculate_distribution(): { x: number[]; P: number[]; v: number[] } {
    if (this.x === null) {
      this.create_grid();
    }
    if (this.v_result === null) {
      this.calculate_velocity();
    }

    if (!this.x || this.v_result === null || this.lam === null) {
      throw new Error("Ошибка инициализации данных перед расчетом распределения");
    }

    const d = this.data.d;
    const rho = this.fluid.rho;
    const k_local = this.data.k_local;

    this.P = this.x.map(val => {
      return this.data.Pn - k_local * (this.lam as number) * val * (rho * Math.pow(this.v_result as number, 2)) / (2.0 * d);
    });

    this.v = new Array(this.x.length).fill(this.v_result);

    return { x: this.x, P: this.P, v: this.v };
  }

  validate_grid(): { isValid: boolean; message: string } {
    if (this.x === null || this.P === null || this.v === null) {
      return { isValid: false, message: "Сетка не создана" };
    }

    const hasNanX = this.x.some(val => Number.isNaN(val));
    const hasNanP = this.P.some(val => Number.isNaN(val));
    const hasNanV = this.v.some(val => Number.isNaN(val));

    if (hasNanX || hasNanP || hasNanV) {
      return { isValid: false, message: "Обнаружены NaN" };
    }

    return { isValid: true, message: "OK" };
  }

  get_results_dict(): StationaryResults {
    if (!this.x || !this.P || !this.v || this.v_result === null || this.Re === null || this.lam === null || this.dx === null || this.dt === null || this.N === null) {
      throw new Error("Результаты еще не рассчитаны");
    }

    return {
      x: [...this.x],
      P: [...this.P],
      v: [...this.v],
      v_result: this.v_result,
      Re: this.Re,
      lam: this.lam,
      iterations: this.iterations,
      rho: this.fluid.rho,
      nu: this.fluid.nu,
      dx: this.dx,
      dt: this.dt,
      N: this.N,
    };
  }
}