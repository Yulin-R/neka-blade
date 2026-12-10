export const SIMULATION_STEP_MS = 1000 / 60;

const MAX_CATCH_UP_STEPS = 5;
const STEP_TOLERANCE_MS = 0.000001;

export class FixedStepClock {
  constructor({
    stepMilliseconds = SIMULATION_STEP_MS,
    maxCatchUpSteps = MAX_CATCH_UP_STEPS,
  } = {}) {
    if (!Number.isFinite(stepMilliseconds) || stepMilliseconds <= 0) {
      throw new RangeError("stepMilliseconds must be a positive finite number");
    }

    if (!Number.isInteger(maxCatchUpSteps) || maxCatchUpSteps < 1) {
      throw new RangeError("maxCatchUpSteps must be a positive integer");
    }

    this.stepMilliseconds = stepMilliseconds;
    this.maxCatchUpSteps = maxCatchUpSteps;
    this.accumulatorMilliseconds = 0;
    this.droppedMilliseconds = 0;
  }

  reset() {
    this.accumulatorMilliseconds = 0;
    this.droppedMilliseconds = 0;
  }

  advance(frameMilliseconds, step) {
    if (!Number.isFinite(frameMilliseconds) || frameMilliseconds < 0) {
      throw new RangeError("frameMilliseconds must be a non-negative finite number");
    }

    if (typeof step !== "function") {
      throw new TypeError("step must be a function");
    }

    this.accumulatorMilliseconds += frameMilliseconds;

    let steps = 0;
    while (
      this.accumulatorMilliseconds + STEP_TOLERANCE_MS >= this.stepMilliseconds
      && steps < this.maxCatchUpSteps
    ) {
      step(this.stepMilliseconds / 1000);
      this.accumulatorMilliseconds -= this.stepMilliseconds;
      steps += 1;
    }

    let droppedMilliseconds = 0;
    if (
      steps === this.maxCatchUpSteps
      && this.accumulatorMilliseconds + STEP_TOLERANCE_MS >= this.stepMilliseconds
    ) {
      droppedMilliseconds = this.accumulatorMilliseconds
        - (this.accumulatorMilliseconds % this.stepMilliseconds);
      this.accumulatorMilliseconds %= this.stepMilliseconds;
      this.droppedMilliseconds += droppedMilliseconds;
    }

    if (this.accumulatorMilliseconds < 0) {
      this.accumulatorMilliseconds = 0;
    }

    return {
      steps,
      alpha: this.accumulatorMilliseconds / this.stepMilliseconds,
      droppedMilliseconds,
    };
  }
}
