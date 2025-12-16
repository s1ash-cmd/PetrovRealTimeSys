import { PipelineData } from './PipelineData';
import { FluidProp } from './FluidProp';
import { FrictionCalc } from './FrictionCalc';
import { StationaryResults } from './StationaryModel';

export class ScheduleChange {
  time_moment: number;
  P_Start: number | null;
  P_End: number | null;
  applied: boolean;

  constructor(time_moment: number, P_Start: number | null = null, P_End: number | null = null) {
    this.time_moment = time_moment;
    this.P_Start = P_Start;
    this.P_End = P_End;
    this.applied = false;
  }
}

export interface NonStationaryState {
  time: number;
  x: number[];
  P: number[];
  v: number[];
  dt: number;
  step_count: number;
}

export interface HistorySnapshot {
  time: number;
  P: number[];
  v: number[];
  P_Start: number;
  P_End: number;
}

export class NonStationaryModel {
  data: PipelineData;
  fluid: FluidProp;
  use_parallel: boolean;

  x: number[];
  P: number[];
  v: number[];

  N: number;
  dx: number;
  dt: number;

  rho: number;
  c: number;
  Z: number; // Волновой импеданс (ρ * c)

  P_Start: number;
  P_End: number;

  time: number;
  step_count: number;
  history: HistorySnapshot[];
  scheduled_changes: ScheduleChange[];

  IA: number[]; // Инвариант I_A (слева направо)
  IB: number[]; // Инвариант I_B (справа налево)

  constructor(
    data: PipelineData,
    fluid: FluidProp,
    stationary_results: StationaryResults,
    use_parallel: boolean = false
  ) {
    this.data = data;
    this.fluid = fluid;
    this.use_parallel = use_parallel;

    // Инициализация из стационарного решения
    this.x = [...stationary_results.x];
    this.P = [...stationary_results.P];
    this.v = [...stationary_results.v];

    this.N = this.x.length;
    this.dx = stationary_results.dx;
    this.dt = stationary_results.dt;

    // Волновой импеданс
    this.rho = fluid.rho;
    this.c = data.c;
    this.Z = this.rho * this.c;

    // Граничные условия (начальные)
    this.P_Start = data.Pn;
    this.P_End = data.Pk;

    this.time = 0.0;
    this.step_count = 0;
    this.history = [];
    this.scheduled_changes = [];

    // Инварианты
    this.IA = new Array(this.N).fill(0);
    this.IB = new Array(this.N).fill(0);
  }

  add_scheduled_change(time_moment: number, P_Start: number | null = null, P_End: number | null = null) {
    const change = new ScheduleChange(time_moment, P_Start, P_End);
    this.scheduled_changes.push(change);
    this.scheduled_changes.sort((a, b) => a.time_moment - b.time_moment);
  }

  clear_scheduled_changes() {
    this.scheduled_changes = [];
  }

  apply_scheduled_changes() {
    for (const change of this.scheduled_changes) {
      if (!change.applied && this.time >= change.time_moment) {
        if (change.P_Start !== null) {
          this.P_Start = change.P_Start;
        }
        if (change.P_End !== null) {
          this.P_End = change.P_End;
        }
        change.applied = true;
      }
    }
  }

  set_boundary_conditions(P_Start: number | null = null, P_End: number | null = null) {
    if (P_Start !== null) {
      this.P_Start = P_Start;
    }
    if (P_End !== null) {
      this.P_End = P_End;
    }
  }

  calc_friction_term(): number[] {
    const d = this.data.d;
    const nu = this.fluid.nu;
    const epsilon = this.data.epsilon;
    const formula = this.data.friction_formula;

    const friction = new Array(this.N).fill(0);

    for (let i = 0; i < this.N; i++) {
      const v = this.v[i];
      if (Math.abs(v) < 1e-9) {
        friction[i] = 0;
      } else {
        const Re = (Math.abs(v) * d) / nu;
        const lam = FrictionCalc.calculate(Re, epsilon, formula);
        friction[i] = (lam * v * Math.abs(v)) / (2 * d);
      }
    }
    return friction;
  }

  compute_invariants_sequential(friction: number[]) {
    const Z = this.Z;

    // I_A: из точки i-1 в точку i (волна вправо)
    this.IA[0] = 0; // Граница определяется отдельно
    for (let i = 1; i < this.N; i++) {
      const P_A = this.P[i - 1];
      const v_A = this.v[i - 1];
      const f_A = friction[i - 1];
      this.IA[i] = P_A + Z * v_A - Z * f_A * this.dt;
    }

    // I_B: из точки i+1 в точку i (волна влево)
    this.IB[this.N - 1] = 0; // Граница определяется отдельно
    for (let i = 0; i < this.N - 1; i++) {
      const P_B = this.P[i + 1];
      const v_B = this.v[i + 1];
      const f_B = friction[i + 1];
      this.IB[i] = P_B - Z * v_B + Z * f_B * this.dt;
    }
  }

  step(): { P: number[]; v: number[]; time: number } {
    // 1. Применяем запланированные изменения ГУ
    this.apply_scheduled_changes();

    const Z = this.Z;

    // 2. Расчет трения
    const friction = this.calc_friction_term();

    // 3. Расчет инвариант
    this.compute_invariants_sequential(friction);

    // 4. Новые массивы
    const P_new = new Array(this.N).fill(0);
    const v_new = new Array(this.N).fill(0);

    // 5. Внутренние точки
    for (let i = 1; i < this.N - 1; i++) {
      P_new[i] = 0.5 * (this.IA[i] + this.IB[i]);
      v_new[i] = 0.5 * (this.IA[i] - this.IB[i]) / Z;
    }

    // 6. Граничные условия
    // Левая граница: P задано, v из I_B
    P_new[0] = this.P_Start;
    v_new[0] = (P_new[0] - this.IB[0]) / Z;

    // Правая граница: P задано, v из I_A
    P_new[this.N - 1] = this.P_End;
    v_new[this.N - 1] = (this.IA[this.N - 1] - P_new[this.N - 1]) / Z;

    // 7. Проверка стабильности
    if (P_new.some(isNaN) || v_new.some(isNaN)) {
      throw new Error("Численная нестабильность: обнаружены NaN");
    }

    // 8. Обновление состояния
    this.P = P_new;
    this.v = v_new;
    this.time += this.dt;
    this.step_count++;

    return { P: this.P, v: this.v, time: this.time };
  }

  save_state() {
    this.history.push({
      time: this.time,
      P: [...this.P],
      v: [...this.v],
      P_Start: this.P_Start,
      P_End: this.P_End,
    });
  }

  get_state(): NonStationaryState {
    return {
      time: this.time,
      x: [...this.x],
      P: [...this.P],
      v: [...this.v],
      dt: this.dt,
      step_count: this.step_count,
    };
  }

  get_history(): HistorySnapshot[] {
    return this.history;
  }
}