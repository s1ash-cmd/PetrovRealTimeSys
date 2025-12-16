export class FrictionCalc {
  static readonly Formula: string[] = [
    "Стокс/Блазиус/Альтшуль",
    "Колбрука-Уайта"
  ];

  static calculate(Re: number, epsilon: number, formula_var: number): number {
    if (Re <= 0) {
      return 0;
    }

    if (formula_var === 0) {
      return FrictionCalc.stokes_blasius_altshul(Re, epsilon);
    } else if (formula_var === 1) {
      return FrictionCalc.colebrook_white(Re, epsilon);
    } else {
      return FrictionCalc.stokes_blasius_altshul(Re, epsilon);
    }
  }

  static stokes_blasius_altshul(Re: number, epsilon: number): number {
    // Ламинарный - Стокс
    if (Re <= 2320) {
      return 64 / Re;
    }
    // Переходный - Гинзбург
    else if (Re <= 10000) {
      const gamma = 1 - Math.exp(-0.002 * (Re - 2320));
      const lam_lam = 64 / Re;
      const lam_turb = 0.3164 / Math.pow(Re, 0.25);
      return lam_lam * (1 - gamma) + lam_turb * gamma;
    }
    // Турбулентный, гладкие трубы - Блазиус
    else if (Re <= 10 / epsilon) {
      return 0.3164 / Math.pow(Re, 0.25);
    }
    // Смешанное трение - Альтшуль
    else if (Re <= 500 / epsilon) {
      return 0.11 * Math.pow(epsilon + 68 / Re, 0.25);
    }
    // Квадратичное трение - Шифринсон
    else {
      return 0.11 * Math.pow(epsilon, 0.25);
    }
  }

  static colebrook_white(Re: number, epsilon: number, accuracy: number = 1e-6): number {
    if (Re <= 2320) {
      return 64 / Re;
    }

    // Начальное приближение
    let lam = 0.02;
    const maxIter = 100;

    for (let i = 0; i < maxIter; i++) {
      try {
        const sqrtLam = Math.sqrt(lam);
        const term = epsilon / 3.7 + 2.51 / (Re * sqrtLam);

        const f_val = 1 / sqrtLam + 2 * Math.log10(term);

        const df_val = -0.5 * Math.pow(lam, -1.5) - 2.51 / (
          Re * lam * sqrtLam * Math.LN10 * term
        );

        if (Math.abs(df_val) < 1e-12) {
          break;
        }

        let lam_new = lam - f_val / df_val;

        if (lam_new <= 0) {
          lam_new = lam / 2;
        }

        if (Math.abs(lam_new - lam) < accuracy) {
          return lam_new;
        }

        lam = lam_new;
      } catch (e) {
        break;
      }
    }
    return lam;
  }
}
