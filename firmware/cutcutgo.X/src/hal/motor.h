#ifndef __INC_HAL_MOTOR_H
#define __INC_HAL_MOTOR_H

#include "hal/config.h"

#define HAL_MOTOR_SPEED_MAX         800
#define HAL_MOTOR_SPEED_MIN         2300

#define HAL_MOTOR_SPEED_KICK        100

#define HAL_MOTOR_SPEED_X       2000
/* X value used for jobs after the power-on warm-up (protocol.c sets it after homing X); original 1800. */
#define HAL_MOTOR_SPEED_X_RUN   1800

/* Gentle stepping of X when X is the minor axis of a coupled move (measured with $PUL: small,
 * frequent, soft pulses are much quieter than one 8-count burst at 25 % drive). */
#define HAL_MOTOR_GENTLE_SPEED      2050    /* about 15 % drive */
#define HAL_MOTOR_GENTLE_CHUNK      4       /* encoder counts per sub-burst */
#define HAL_MOTOR_GENTLE_GAP_MS     3       /* pause between sub-bursts */
#define HAL_MOTOR_SPEED_Y       1500
#define HAL_MOTOR_SPEED_TOOL1   2100
#define HAL_MOTOR_SPEED_TOOL2   2000


typedef enum {
    HAL_MOTOR_IDLE,
    HAL_MOTOR_DRIVEN,
    HAL_MOTOR_BRAKE
} hal_motor_state_t;

typedef enum {
    HAL_MOTOR_DIR_CCW = -1,
    HAL_MOTOR_STOP,
    HAL_MOTOR_DIR_CW,
} hal_motor_direction_t;

typedef enum {
    HAL_MOTOR_DIRECT,
    HAL_MOTOR_PWM
} hal_motor_mode_t;


/**
 * Motor model structure.
 * 
 * This structure specifies the hardware configuration of a motor
 * (ocm, in1, in2, encA, encB, pwm_in1, pwm_in2) and keeps track
 * of its state (speed, mode, direction, steps).
 */

typedef struct {
    /* Motor pin configuration. */
    int ocm;
    int in1;                        /* DC motor driver IN1 pin config */
    int in2;                        /* DC motor driver IN2 pin config */
    int encA;                       /* Optical encoder A pin */
    int encB;                       /* Opical encoder B pin */
    volatile uint32_t *pwm_in1;     /* DC motor driver IN1 pin mux */
    volatile uint32_t *pwm_in2;     /* DC motor driver IN2 pin mux*/
    
    /* Motor mode, speed and direction. */
    int speed;                          /* Motor current speed */
    int hard_limit_threshold;           /* Hard limit detection threshold. */

    hal_motor_mode_t mode;              /* Motor mode (PWM, direct) */
    hal_motor_direction_t direction;    /* Current motor direction (CW, CCW, STOP). */
    
    /* Quadratic Incremental Encoder state. */
    uint8_t enc_cur_state;              /* Quadratic Incremental Encoder current state */
    uint8_t enc_old_state;              /* Quadratic Incremental Encoder old state (both used to detect direction) */
    
    /* Command */
    volatile hal_motor_state_t state;   /* Motor state. */
    int command_steps;                  /* Number of steps to perform (if motor is driven by this driver). */
    int current_steps;                  /* Current number of steps performed. */
    bool inv_encoder;                   /* Invert encoder */
    bool manual;                        /* Manual mode (not driven by our motion control planner. */
    
    int error_steps;
    int wd_prev_steps;                  /* Watchdog: number of steps previously monitored. */
    bool wd_armed;                      /* Watchdog armed state. */
    int wd_stall_counter;
    
    /* Relative position for the axis. */
    int rel_pos;
    int rel_pos_th;
    
    /* GRBL axis number. */
    int grbl_axis;
    
    /* Free wheel. */
    bool free;

    /* Gentle stepping: one step delivered as several small sub-bursts (see hal_motor_step_gentle). */
    volatile int sub_remaining;         /* Counts still to deliver after the current sub-burst. */
    volatile int sub_wait;              /* ms to wait before the next sub-burst. */
    hal_motor_direction_t sub_dir;
    bool sub_active;                    /* Speed has been switched to the gentle value. */
    int sub_saved_speed;
} hal_motor_driver_t;

/* Hardware motors declaration (export). */
extern hal_motor_driver_t HAL_MOTOR_X;
extern hal_motor_driver_t HAL_MOTOR_Y;
extern hal_motor_driver_t HAL_MOTOR_TOOL1;
extern hal_motor_driver_t HAL_MOTOR_TOOL2;
extern hal_motor_driver_t HAL_MOTOR_ACCESSORY;

/**
 * Exported functions
 */

/* Driver initialization. */
void hal_motor_driver_init(void);

/* Motor initialization. */
int hal_motor_init(hal_motor_driver_t *motor, hal_motor_mode_t mode);
int hal_motor_set_mode(hal_motor_driver_t *motor, hal_motor_mode_t mode);

/* Motor control. */
int hal_motor_set_speed(hal_motor_driver_t *motor, uint32_t speed);
int hal_motor_step(hal_motor_driver_t *motor, int steps, hal_motor_direction_t direction);
int hal_motor_step_gentle(hal_motor_driver_t *motor, int steps, hal_motor_direction_t direction);
void hal_motor_gentle_tick(void);   /* call every 1 ms (timer interrupt) */

/* ---- Servo drive (experimental, $VS / $VP commands) ----
 * Continuous drive of X and Y with a 1 kHz position loop per axis: synchronised reference from a
 * trapezoidal profile along the path, velocity feed-forward, friction (dead band) compensation,
 * PI correction. Positions are encoder counts, positive = CCW command direction. */
#define HAL_X_COUNTS_PER_MM   94.08f
#define HAL_Y_COUNTS_PER_MM   233.12f
#define HAL_SERVO_LOG_MAX     300

typedef struct {
    float d0;    /* dead band / friction compensation, % drive */
    float kff;   /* velocity feed-forward, % drive per (count/ms) */
    float kp;    /* % drive per count of position error */
    float ki;    /* % drive per (count * s) of integrated error */
    float dz;    /* dead zone at rest: no drive while |error| <= dz counts (hysteresis 2.5 x dz) */
    float kd;    /* % drive per (count/ms) of speed error (damping) */
} hal_servo_params_t;

extern hal_servo_params_t HAL_SERVO_X;
extern hal_servo_params_t HAL_SERVO_Y;

/* Run a move of dx, dy counts at v mm/s path speed with acc mm/s^2. Blocks until done.
 * Returns the result code (1 done, 2 following error, 3 stuck, 4 timeout) or -1 (not started). */
int hal_servo_run(float dx, float dy, float v_mm_s, float a_mm_s2, int *n_out, int *dec_out, int *time_ms);
/* Log: 0 = X position, 1 = Y position (counts), 2 = X drive, 3 = Y drive (0.1 %). */
const int16_t *hal_servo_log(int which);
void hal_servo_tick(void);          /* call every 1 ms (timer interrupt) */
/* Streaming use by the stepper (X/Y blocks of a job): queue segments, the reference runs on
 * continuously across them. */
extern volatile int hal_servo_job_enabled;   /* 1 = jobs use the servo drive, 0 = old burst drive ($VM) */
bool hal_servo_can_push(void);
void hal_servo_push(float dx_counts, float dy_counts, float v_mm_s);
int hal_servo_take_done(void);      /* segments finished since the last call */
int hal_servo_take_fault(void);     /* fault code since the last call, 0 = none */
bool hal_servo_active(void);
extern volatile int hal_servo_pulse;
extern volatile float hal_servo_vscale;
void hal_servo_joblog(int on);
int hal_servo_log_count(void);
void hal_servo_abort(void);
void hal_motor_wait(hal_motor_driver_t *motor);
hal_motor_state_t hal_motor_get_state(hal_motor_driver_t *motor);
void hal_motor_stop(hal_motor_driver_t *motor);
int hal_motor_set_free(hal_motor_driver_t *motor);
int hal_motor_get_current_steps(hal_motor_driver_t *motor);

/* Diagnostics ($MID command): record the encoder count of a motor once per ms.
 * mode 0: drive at 'speed' for run_ms, then brake; mode 1: one normal 8-count burst.
 * Returns the number of samples (cumulative counts in the direction of travel) or -1. */
#define HAL_MOTOR_ID_MAX 300
int hal_motor_identify(hal_motor_driver_t *motor, int mode, uint32_t speed,
                       hal_motor_direction_t dir, int run_ms, int total_ms);
const int16_t *hal_motor_identify_samples(void);

/* Diagnostics ($PUL command): a train of n bursts, each braking after 'counts' encoder counts,
 * started every period_ms, to listen to pulse shapes without the planner. Returns the total of
 * counts moved (including the coast), *incomplete = bursts that had not finished in time, or -1. */
int hal_motor_pulse_train(hal_motor_driver_t *motor, uint32_t speed, int counts,
                          hal_motor_direction_t dir, int period_ms, int n, int *incomplete);
int hal_motor_set_direction(hal_motor_driver_t *motor, hal_motor_direction_t direction);

/* Interrupt-driven callback for motors (don't use it, it's required by our interrupt manager). */
void hal_motor_update_callback(void);

/* Callback for motor stall detection. */
void hal_motor_safety_checks(void);

/* Manual mode. */
void hal_motor_set_manual(hal_motor_driver_t *motor, bool manual_mode);

/* Deinit. */
void hal_motor_driver_deinit(void);
int hal_motor_deinit(hal_motor_driver_t *motor);


#endif /* __INC_HAL_MOTOR_H */