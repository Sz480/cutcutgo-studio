/**
 * Motor driver library
 */

/**
 *
 * ISR à revoir, trop d'appels, instabilité.
 */

#include <string.h>
#include <math.h>
#include <stdbool.h>
#include "hal/motor.h"
#include "../grbl/grbl/stepper.h"
#include "definitions.h"
#include "config.h"
#include "../grbl/grbl/grbl.h"

#define M_CW    1
#define M_CCW   -1
#define M_NULL  0
#define M_ERR   2

#define M_DIR_CW    1
#define M_DIR_CCW   2

/* Define X MOTOR driver pins and default state. */
hal_motor_driver_t HAL_MOTOR_X = {
    MOTOR_X_OCM,
    MOTOR_X_DRIVER_IN1,
    MOTOR_X_DRIVER_IN2,
    MOTOR_X_DRIVER_ENC_A,
    MOTOR_X_DRIVER_ENC_B,
    &MOTOR_X_DRIVER_PWM_IN1,
    &MOTOR_X_DRIVER_PWM_IN2,
    0,
    200, /* Hard limit threshold. */
    HAL_MOTOR_PWM,
    HAL_MOTOR_STOP,
    0,
    0,
    HAL_MOTOR_IDLE,
    0,
    0,
    false
};

/* Define Y MOTOR driver pins and default state. */
hal_motor_driver_t HAL_MOTOR_Y = {
    MOTOR_Y_OCM,
    MOTOR_Y_DRIVER_IN1,
    MOTOR_Y_DRIVER_IN2,
    MOTOR_Y_DRIVER_ENC_A,
    MOTOR_Y_DRIVER_ENC_B,
    &MOTOR_Y_DRIVER_PWM_IN1,
    &MOTOR_Y_DRIVER_PWM_IN2,
    0,
    200, /* Hard limit threshold. */
    HAL_MOTOR_PWM,
    HAL_MOTOR_STOP,
    0,
    0,
    HAL_MOTOR_IDLE,
    0,
    0,
    false
};

/* Define TOOL1 MOTOR driver pins and default state. */
hal_motor_driver_t HAL_MOTOR_TOOL1 = {
    MOTOR_TOOL1_OCM,
    MOTOR_TOOL1_DRIVER_IN1,
    MOTOR_TOOL1_DRIVER_IN2,
    MOTOR_TOOL1_DRIVER_ENC_A,
    MOTOR_TOOL1_DRIVER_ENC_B,
    &MOTOR_TOOL1_DRIVER_PWM_IN1,
    &MOTOR_TOOL1_DRIVER_PWM_IN2,
    0,
    200, /* Hard limit threshold. */
    HAL_MOTOR_PWM,
    HAL_MOTOR_STOP,
    0,
    0,
    HAL_MOTOR_IDLE,
    0,
    0,
    true
};

/* Define TOOL2 MOTOR driver pins and default state. */
hal_motor_driver_t HAL_MOTOR_TOOL2 = {
    MOTOR_TOOL2_OCM,
    MOTOR_TOOL2_DRIVER_IN1,
    MOTOR_TOOL2_DRIVER_IN2,
    MOTOR_TOOL2_DRIVER_ENC_A,
    MOTOR_TOOL2_DRIVER_ENC_B,
    &MOTOR_TOOL2_DRIVER_PWM_IN1,
    &MOTOR_TOOL2_DRIVER_PWM_IN2,
    0,
    200, /* Hard limit threshold. */
    HAL_MOTOR_PWM,
    HAL_MOTOR_STOP,
    0,
    0,
    HAL_MOTOR_IDLE,
    0,
    0,
    true
};

/* Define ACCESSORY MOTOR driver pins and default state. */
hal_motor_driver_t HAL_MOTOR_ACCESSORY = {
    MOTOR_ACCESSORY_OCM,
    MOTOR_ACCESSORY_DRIVER_IN1,
    MOTOR_ACCESSORY_DRIVER_IN2,
    MOTOR_ACCESSORY_DRIVER_ENC_A,
    MOTOR_ACCESSORY_DRIVER_ENC_B,
    &MOTOR_ACCESSORY_DRIVER_PWM_IN1,
    &MOTOR_ACCESSORY_DRIVER_PWM_IN2,
    0,
    HAL_MOTOR_PWM,
    HAL_MOTOR_STOP,
    0,
    0,
    HAL_MOTOR_IDLE,
    0,
    0,
    false
};

/* Globals. */
bool gb_pwm_init = false;
bool gb_motor_lookup_init = false;
static hal_motor_driver_t *ga_motor_lookup[16];

/**
 * Motor lookup table helper.
 * 
 * This function registers a given motor encoder pins into our global
 * encoder lookup table. This will be used by hal_motor_update_callback()
 * to determine which motor has been triggered (optical encoder) when
 * GPIO edge interrupt is raised.
 * 
 * @param p_motor pointer to a motor structure (hal_motor_driver_t*)
 */
void hal_motor_lookup_register(hal_motor_driver_t *p_motor)
{
    ga_motor_lookup[p_motor->encA & 0x0F] = p_motor;
    ga_motor_lookup[p_motor->encB & 0x0F] = p_motor;
}

/**
 * Initialize the motor/encoder lookup table.
 */

void hal_motor_lookup_init(void)
{
    for (int i=0; i<16; i++)
        ga_motor_lookup[i] = NULL;
    
    hal_motor_lookup_register(&HAL_MOTOR_X);
    hal_motor_lookup_register(&HAL_MOTOR_Y);
    hal_motor_lookup_register(&HAL_MOTOR_TOOL1);
    hal_motor_lookup_register(&HAL_MOTOR_TOOL2);
    hal_motor_lookup_register(&HAL_MOTOR_ACCESSORY);
}

void hal_motor_enable_encoder(hal_motor_driver_t *motor, bool enabled)
{
    if (enabled)
    {
        /* Enable encA/encB pin change notification. */
        CNENG |= (1 << (motor->encA & 0x0F));
        CNENG |= (1 << (motor->encB & 0x0F));
    }
    else
    {
        /* Disable encA/encB pin change notification. */
        CNENG &= ~(1 << (motor->encA & 0x0F));
        CNENG &= ~(1 << (motor->encB & 0x0F));
    }
}   

/**
 * Motor API
 */

/**
 * Initialize the motor HAL.
 * 
 * This function sets TIMER2 if not already initialized. This timer is used
 * to drive PWM motor GPIOs. Motors are totally controlled by hardware and
 * interrupts (full-async).
 */

int hal_motor_pwm_init(void)
{
    if (!gb_pwm_init)
    {
        /* Set Timer 2.*/
        T2CON   = 0x0;      // Disable timer 2 when setting it up
        TMR2    = 0;        // Set timer 2 counter to 0

        /* Set up the period. Period = PBCLK3 frequency, which is SYS_FREQ / 2, divided by 20000Hz and then divided by 8 for our chosen pre-scaler. */
        PR2 = SYS_FREQ / 2 / 20000;
        
#if 0
        // Enable Timer2 interrupt
        IPC2SET = 0x00000005; /* Priority: 1, Sub-priority: 1 */
        IFS0 &= ~(1 << 9);
        IEC0 |= (1 << 9);
#endif

        // Set up the pre-scaler
        //T2CONbits.TCKPS = 0b101; // Pre-scale of 32
        T2CONbits.TCKPS = 0b000; // Pre-scale of 1

        // Turn on timer 2
        T2CONbits.TON  = 1;

        gb_pwm_init = true;
    }
    
    /* Success. */
    return 0;
}


/**
 * Deinitialize the motor HAL.
 * 
 * This function sets TIMER2 if not already initialized. This timer is used
 * to drive PWM motor GPIOs. Motors are totally controlled by hardware and
 * interrupts (full-async).
 */

int hal_motor_pwm_deinit(void)
{
    if (gb_pwm_init)
    {
        // Turn off timer 2
        T2CONbits.TON  = 0;

        gb_pwm_init = false;
    }
    
    /* Success. */
    return 0;
}

/**
 * Initialize a DC motor driver IN1/IN2 pins.
 * 
 * Sets IN1/IN2 pins as PWM output.
 * 
 * @param motor pointer to a motor structure.
 * @return Always 0.
 */

int hal_motor_pwm_ocm_init(hal_motor_driver_t *motor)
{
    switch (motor->ocm)
    {
        case 1:
        {
            OC1CON = 0;
            OC1CONbits.OCTSEL = 0;
            OC1CONbits.OCM = 0b110;
            OC1RS = 0;
            OC1CONbits.ON = 1;
        }
        break;
        
        case 2:
        {
            OC2CON = 0;
            OC2CONbits.OCTSEL = 0;
            OC2CONbits.OCM = 0b110;
            OC2RS = 0;
            OC2CONbits.ON = 1;            
        }
        break;
        
        case 3:
        {
            OC3CON = 0;
            OC3CONbits.OCTSEL = 0;
            OC3CONbits.OCM = 0b110;
            OC3RS = 0;
            OC3CONbits.ON = 1;            
        }
        break;
        
        case 4:
        {
            OC4CON = 0;
            OC4CONbits.OCTSEL = 0;
            OC4CONbits.OCM = 0b110;
            OC4RS = 0;
            OC4CONbits.ON = 1;            
        }
        break;
        
        case 5:
        {
            OC5CON = 0;
            OC5CONbits.OCTSEL = 0;
            OC5CONbits.OCM = 0b110;
            OC5RS = 0;
            OC5CONbits.ON = 1;            
        }
        break;
    }
    
    /* Success. */
    return 0;
}


/**
 * Sets the direction of a motor.
 * 
 * Drive the DC motor driver corresponding to a given motor to make the motor
 * turn in one direction or another, or simply stops the motor.
 * 
 * @param motor pointer to a motor structure corresponding to the motor to drive.
 * @param direction Direction in which the motor should go.
 * @return  Always 0.
 */

int hal_motor_set_direction(hal_motor_driver_t *motor, hal_motor_direction_t direction)
{
    switch (motor->mode)
    {
        /* Direct drive of DC motor. */
        case HAL_MOTOR_DIRECT:
        {
            switch (direction)
            {
                case HAL_MOTOR_DIR_CW:
                {
                    /* Forward: IN1=1 IN2=0. */
                    GPIO_PinWrite(motor->in1, true);
                    GPIO_PinWrite(motor->in2, false);
                }
                break;

                case HAL_MOTOR_DIR_CCW:
                {
                    /* Forward: IN1=1 IN2=0. */
                    GPIO_PinWrite(motor->in1, false);
                    GPIO_PinWrite(motor->in2, true);            
                }
                break;

                default:
                case HAL_MOTOR_STOP:
                {
                    /* Forward: IN1=1 IN2=0. */
                    GPIO_PinWrite(motor->in1, false);
                    GPIO_PinWrite(motor->in2, false);       
                }
                break;
            }

        }
        break;
        
        case HAL_MOTOR_PWM:
        {
            /* Enable PWM pins based on direction. */
            switch (direction)
            {
                case HAL_MOTOR_DIR_CW:
                {
                    /* Forward slow decay: in1=Vcc, in2=PWM*/
                    *motor->pwm_in2 = 0b1011;
                    *motor->pwm_in1 = 0b0000;
                    GPIO_PinWrite(motor->in1, true);
                    
                }
                break;
                
                case HAL_MOTOR_DIR_CCW:
                {
                    /* Reverse slow decay: in1=PWM, in2=Vcc*/
                    *motor->pwm_in1 = 0b1011;
                    *motor->pwm_in2 = 0b0000;
                    GPIO_PinWrite(motor->in2, true);
                }
                break;
                
                default:
                case HAL_MOTOR_STOP:
                {
                    *motor->pwm_in1 = 0b0000;
                    *motor->pwm_in2 = 0b0000;
                    GPIO_PinWrite(motor->in1, true);
                    GPIO_PinWrite(motor->in2, true);
                }
                break;
            }
        }
        break;
    }    
    /* Save direction. */
    motor->direction = direction;
    
    /* Success. */
    return 0;
}

/**
 * Initializes a motor.
 * 
 * @param motor pointer to a motor structure (hal_motor_driver_t*)
 * @param mode Driving mode (PWM or direct)
 * @return Always 0.
 */

int hal_motor_init(hal_motor_driver_t *motor, hal_motor_mode_t mode)
{
    /* Init timer2 if required. */
    hal_motor_pwm_init();
   
    /* Initialize motor lookup table if required. */
    hal_motor_lookup_init();
  
    /* Save mode. */
    hal_motor_set_mode(motor, mode);

    /* Set default direction. */
    hal_motor_set_direction(motor, HAL_MOTOR_STOP);
    
    /* Set default speed. */
    hal_motor_set_speed(motor, HAL_MOTOR_SPEED_MIN);
    
    /* Set encA/encB pins as input. */
    GPIO_PinInputEnable(motor->encA);
    GPIO_PinInputEnable(motor->encB);
    
    /* Enable pulldown for Change Notification. */
    hal_motor_enable_encoder(motor, true);
    
    /* Enable change notification for port G. */
    if (!CNCONGbits.ON)
    {
        CNCONGbits.ON = 1;
    }
    
    /* Initialize encoder state. */
    motor->enc_cur_state = (PORTG >> (motor->encA & 0x0F)) & 0x03;
    
    /* Initialize motor's relative position. */
    motor->rel_pos = 0;
    motor->rel_pos_th = 0;
    
    /* Manual mode disabled by default. */
    motor->manual = false;
       
    /* Success. */
    return 0;
}


/**
 * Deinitializes a motor.
 * 
 * @param motor pointer to a motor structure (hal_motor_driver_t*)
 * @return Always 0.
 */

int hal_motor_deinit(hal_motor_driver_t *motor)
{   
    /* Set direct mode and stop motor (in1 and in2 set to 0) */
    hal_motor_set_mode(motor, HAL_MOTOR_DIRECT);
    hal_motor_set_direction(motor, HAL_MOTOR_STOP);
    
    /* Enable pulldown for Change Notification. */
    hal_motor_enable_encoder(motor, false);
    
    /* Disable change notification for port G. */
    if (CNCONGbits.ON)
    {
        CNCONGbits.ON = 0;
    }
       
    /* Success. */
    return 0;
}

/**
 * Set motor mode.
 * 
 * @param motor pointer to the motor structure to drive.
 * @param mode PWM or direct
 * @return Always 0
 */

int hal_motor_set_mode(hal_motor_driver_t *motor, hal_motor_mode_t mode)
{
    switch (mode)
    {
        case HAL_MOTOR_DIRECT:
        {
            /* Set direction of motor driver pins. */
            GPIO_PinOutputEnable(motor->in1);
            GPIO_PinOutputEnable(motor->in2);
        }
        break;

        case HAL_MOTOR_PWM:
        {
            /* Set direction of motor driver pins. */
            GPIO_PinOutputEnable(motor->in1);
            GPIO_PinOutputEnable(motor->in2);
            
            /* Connect corresponding OCM to PWM pins. */
            hal_motor_pwm_ocm_init(motor);
        }
        break;

        default:
            break;
    }

    /* Save mode. */
    motor->mode = mode;
    
    /* Success. */
    return 0;
}


/**
 * Set motor speed.
 * 
 * @param motor pointer to a motor structure
 * @param speed speed in number of ticks (depending of TIMER2 configuration)
 * @return Always 0
 */

int hal_motor_set_speed(hal_motor_driver_t *motor, uint32_t speed)
{
    if (motor->mode == HAL_MOTOR_PWM)
    {
        switch (motor->ocm)
        {
            case 1:
            {
                OC1RS = speed;
            }
            break;

            case 2:
            {
                OC2RS = speed;
            }
            break;

            case 3:
            {
                OC3RS = speed;
            }
            break;

            case 4:
            {
                OC4RS = speed;
            }
            break;

            case 5:
            {
                OC5RS = speed;
            }
            break;
        }
    }
    
    /* Save speed. */
    motor->speed = speed;
            
    /* Success. */
    return 0;
}

/**
 * Ask the motor driver to turn a given number of steps. 
 * 
 * The motor driver will start driving the motor to make it
 * turn the given number of steps in the specified direction.
 * It will monitor the motor progress and makes it stop when
 * the number of steps have been reached.
 * 
 * TODO: handle motor hangs (watchdog)
 * 
 * @param motor pointer to a motor structure
 * @param steps number of steps to do
 * @param direction direction (CW or CCW)
 * @return Always 0.
 */

int hal_motor_step(hal_motor_driver_t *motor, int steps, hal_motor_direction_t direction)
{
    //char dbg[256];
    int offset = 0;

#if 0
    snprintf(dbg, 256, "rel. pos: %d\r\n", motor->rel_pos);
    printString(dbg);
    snprintf(dbg, 256, "rel. pos th.: %d\r\n", motor->rel_pos_th);
    printString(dbg);
#endif
        
    /* Save command. */
    //motor->command_steps = steps; 
        
    switch (direction)
    {
        case HAL_MOTOR_DIR_CCW:
        {
            offset = (motor->rel_pos - motor->rel_pos_th);
        }
        break;
        
        case HAL_MOTOR_DIR_CW:
        {      
            offset = motor->rel_pos_th - motor->rel_pos;            
        }
        break;
        
        default:
            break;
    }
    
    /* Do not exceed an extra step. */
    if (offset > 8)
    {
        offset = 8;
    }
    
    motor->command_steps = 8 + offset;
    motor->current_steps = 0;
    motor->error_steps = 0;
    motor->wd_prev_steps = 0;
    motor->wd_armed = false;
    motor->wd_stall_counter = 0;
    motor->state = HAL_MOTOR_DRIVEN;
    motor->rel_pos_th += 8 * direction;
    
    /* Set motor speed to kick speed. */
    //motor->nominal_speed = HAL_MOTOR_SPEED_MIN;
    //hal_motor_set_speed(motor, HAL_MOTOR_SPEED_KICK);
    
    /* Enable the motor's encoders. */
    hal_motor_enable_encoder(motor, true);
    
    /* Start motor in the given direction. */
    hal_motor_set_direction(motor, direction);
    
    //delay_ms(2);
        
    /* Success. */
    return 0;
}

/**
 * Wait until a given motor finished its action.
 * 
 * @param motor pointer to a motor structure.
 */

void hal_motor_wait(hal_motor_driver_t *motor)
{
    while (motor->state != HAL_MOTOR_IDLE)
    {
        SYS_Tasks();
    }
}

/*********************************
 * Interrupt related routines
 * 
 * (Don't mess with that. Please.)
 ********************************/

/**
 * Update a given motor encoder state (normally triggered by interrupt controller).
 * 
 * @param motor pointer to a motor structure.
 */

void hal_motor_update_encoder_state(hal_motor_driver_t *motor, uint8_t enc_state)
{    
    //char dbg[256];
    int8_t direction;
  
    
    int8_t state_matrix[4][4] = {
        {M_NULL, M_CW,   M_CCW,  M_ERR},
        {M_CCW,  M_NULL, M_ERR,  M_CW},
        {M_CW,   M_ERR,  M_NULL, M_CCW},
        {M_ERR,  M_CCW,  M_CW,   M_NULL}
    };
    
    /*
    int8_t state_matrix[4][4] = {
        {M_NULL, M_NULL,  M_CW,   M_CCW },
        {M_ERR,  M_ERR,  M_CW,  M_CCW },
        {M_ERR,  M_CW,   M_ERR, M_ERR },
        {M_CCW,  M_ERR,  M_ERR, M_ERR },
    };
    */
    
    /* Compare with previous encoder state. */
    direction = state_matrix[motor->enc_cur_state][enc_state];

    switch (direction)
    {
        case M_ERR:
        {
            motor->error_steps++;
            motor->error_total++;
            motor->enc_cur_state = enc_state;
#if 0
            snprintf(dbg, 256, "err steps.: %d\r\n", motor->error_steps);
            printString(dbg);
#endif
        }
        break;

        case M_CW:
        case M_CCW:
        {
            /* Increment number of steps done. */
            if (direction == motor->direction)
            {
                if (motor->inv_encoder)
                    motor->current_steps--;
                else
                    motor->current_steps++;
            }           
            else
            {
                if (motor->inv_encoder)
                    motor->current_steps++;
                else
                    motor->current_steps--;
            }

            /* Keep relative position up to date. */
            if (motor->inv_encoder)
                motor->rel_pos += (-direction);
            else
                motor->rel_pos += direction;


#if 0
            snprintf(dbg, 256, "dir.: %d\r\n", direction);
            printString(dbg);
            snprintf(dbg, 256, "cursteps: %d | cmdsteps: %d\r\n", motor->current_steps, motor->command_steps);
            printString(dbg);
#endif

            
            /* Save current encoder state. */
            motor->enc_cur_state = enc_state;

            /* Shall we reset limits for the axis ? */
            if ((motor->current_steps > 0) && !motor->wd_armed)
            {
                /* motor is not blocked, no hard limit hit. */
                limits_set_state(motor->grbl_axis, false);
                
                /* Hard limit has been set for this move. */
                motor->wd_armed = true;
            }
            
            /* Shall we brake ? */
            if ((motor->state == HAL_MOTOR_DRIVEN) && (motor->current_steps >= motor->command_steps))
            {   
                /* Stop motor. */
                hal_motor_set_direction(motor, HAL_MOTOR_STOP);
                motor->state = HAL_MOTOR_IDLE;
                
                /* Disarm watchdog. */
                motor->wd_armed = false;
                
                /* Go to next move (if not manual mode). */
                if (!motor->manual)
                {
                    //st_execute_next_step();
                }
            }
        }
        break;

        case M_NULL:
        {
            /* Save current encoder state. */
            motor->enc_cur_state = enc_state;
        }
        break;
    }
}


/**
 * Motor quadratic encoder update callback (called by our interrupt controller).
 * 
 * This function is not intended to be called by user code. It is required by the
 * interrupt controller in order to monitor each motor step count !
 */

/* One encoder: feed the decoder only when its two pins differ from the last decoded state.
 * Only motors whose encoder pins are enabled in CNENG are looked at. */
static inline void hal_motor_scan_encoder(hal_motor_driver_t *motor, uint32_t portg)
{
    uint32_t pin = (uint32_t)(motor->encA & 0x0F);
    uint8_t enc_state;

    if ((CNENG & (0x3u << pin)) == 0u) return;
    enc_state = (uint8_t)((portg >> pin) & 0x03u);
    if (enc_state != motor->enc_cur_state)
    {
        hal_motor_update_encoder_state(motor, enc_state);
    }
}

void hal_motor_update_callback(void)
{
    /* Read PORTG once for all encoders. The old code tested CNSTATG per motor and read PORTG
     * per motor; a PORTG read clears the change status of every pin, so when X and Y changed in
     * the same interrupt the Y edge was skipped (later seen as a double step, M_ERR, dropped).
     * Re-read until stable so an edge during processing is not lost either. */
    uint32_t portg = PORTG;
    uint32_t again;
    int n;

    for (n = 0; n < 8; n++)
    {
        hal_motor_scan_encoder(&HAL_MOTOR_X, portg);
        hal_motor_scan_encoder(&HAL_MOTOR_Y, portg);
        hal_motor_scan_encoder(&HAL_MOTOR_TOOL1, portg);
        hal_motor_scan_encoder(&HAL_MOTOR_TOOL2, portg);
        again = PORTG;
        if (again == portg) break;
        portg = again;
    }
}

hal_motor_state_t hal_motor_get_state(hal_motor_driver_t *motor)
{
    return motor->state;
}

int hal_motor_get_current_steps(hal_motor_driver_t *motor)
{
    return motor->current_steps;
}

/* ------------------------------------------------------------------------------------------
 * Servo drive (experimental)
 * ------------------------------------------------------------------------------------------ */

hal_servo_params_t HAL_SERVO_X = { 10.0f, 1.69f, 0.60f, 0.0f, 4.0f };
hal_servo_params_t HAL_SERVO_Y = { 9.0f, 1.58f, 0.60f, 0.0f, 8.0f };

hal_servo_pid_t HAL_PID_X = { 2.2f, 10.0f, 6.0f, 3.61f, 141.7f, 6.0f, 20.0f, 3.0f };
hal_servo_pid_t HAL_PID_Y = { 1.6f, 10.0f, 8.2f, 2.95f, 171.6f, 6.0f, 20.0f, 8.0f };

#define SERVO_UMAX          hal_servo_lim.umax   /* % drive limit ($VA, 1.5.0; was fixed 45) */
#define SERVO_PWM_PERIOD    2400.0f
#define SERVO_ERR_ABORT     300.0f  /* counts */
#define SERVO_MAX_MS        30000
#define SERVO_Q             16      /* queued path segments */
#define SERVO_CREEP         2.0f    /* mm/s, minimum speed while a segment is not finished */
#define SERVO_RESYNC        40.0f   /* counts: re-base the reference when something else moved the axes */

/* One straight path segment (counts, mm). ve2 = squared speed allowed at its end. */
typedef struct {
    float dx, dy, len, v, ux, uy, vj2, ve2;
    float a;    /* path acceleration of this segment, mm/s^2 (1.5.0: from the per-axis limits) */
} sv_seg_t;

/* Speed and acceleration limits ($VA, 1.5.0). Defaults = 1.4.0 behaviour (50 mm/s, 300 mm/s^2,
 * 45 % drive). vitro-servo runs X 200 mm/s / 800 mm/s^2 and Y 125 mm/s / 500 mm/s^2 at up to
 * 80 % drive on the author's machine. */
hal_servo_limits_t hal_servo_lim = { 100.0f, 75.0f, 500.0f, 400.0f, 55.0f };   /* 1.6.0 defaults: run 2 of the
                                                                                      1.5.0 speed test (1.5.0: 50, 50, 300, 300, 45) */

typedef struct {
    volatile bool active;
    volatile int result;
    volatile uint8_t qh, qt;
    volatile int done;      /* finished segments, to be acknowledged by the planner side */
    volatile int fault;
    int unrep;
    bool synced;
    bool logging;
    float a;
    float s, vs;
    float ox, oy;           /* reference at the start of the current segment (counts, CCW positive, absolute) */
    float lx0, ly0;
    float ix, iy;
    int t, ok_ticks, hold_ticks;
    int log_n, dec;
    int dir_x, dir_y;
    int hold_x, hold_y;
    int sp_x, sp_y;
    float ux, uy;
    bool jlog;
    int jt;
    float jsx, jsy, jmx, jmy;
} servo_t;

/* State of the Vitro PID per axis ($VM=2). */
typedef struct {
    float integ, e_prev, d_filt, v_prev, e_let;
    int primed, in_db, let_go, rest_ticks;
} pid_state_t;
static pid_state_t pid_x, pid_y;

static servo_t sv;   /* sv.a > 0: acceleration override of a $VS test move */
static sv_seg_t sv_q[SERVO_Q];
static int16_t sv_log[4][HAL_SERVO_LOG_MAX];
volatile int hal_servo_job_enabled = 1;
volatile float hal_servo_vscale = 1.0f;   /* job speed factor on the programmed feed rate ($VF): 1.0 = F (25 mm/s for F1500) */

const int16_t *hal_servo_log(int which)
{
    return sv_log[which];
}

static void servo_drive(hal_motor_driver_t *m, int *last_dir, float u)
{
    float duty = (u < 0.0f) ? -u : u;
    int dir;

    if (duty < 1.0f)
    {
        if (*last_dir != 0)
        {
            hal_motor_set_direction(m, HAL_MOTOR_STOP);
            *last_dir = 0;
        }
        return;
    }
    if (duty > SERVO_UMAX) duty = SERVO_UMAX;
    dir = (u > 0.0f) ? HAL_MOTOR_DIR_CCW : HAL_MOTOR_DIR_CW;
    hal_motor_set_speed(m, (uint32_t)(SERVO_PWM_PERIOD * (1.0f - duty / 100.0f)));
    if (dir != *last_dir)
    {
        hal_motor_set_direction(m, (hal_motor_direction_t)dir);
        *last_dir = dir;
    }
}

static float servo_axis(const hal_servo_params_t *p, float vref, float err, float *integ, int *hold)
{
    float u;
    float ci;
    float avref = (vref < 0.0f) ? -vref : vref;
    float aerr = (err < 0.0f) ? -err : err;

    if (avref > 0.02f)
    {
        *hold = 0;
        u = ((vref > 0.0f) ? 1.0f : -1.0f) * (p->d0 + p->kff * avref);
    }
    else
    {
        /* Reference at rest (or creeping): dead zone with hysteresis, no drive inside it.
         * Without it the friction compensation hunts around the target and hums. */
        if ((aerr <= p->dz) || ((*hold != 0) && (aerr <= 2.5f * p->dz)))
        {
            *hold = 1;
            *integ = 0.0f;
            return 0.0f;
        }
        *hold = 0;
        u = ((err > 0.0f) ? 1.0f : -1.0f) * p->d0;
    }

    *integ += err * 0.001f;
    if (p->ki > 0.0f)
    {
        ci = 15.0f / p->ki;
        if (*integ > ci) *integ = ci;
        if (*integ < -ci) *integ = -ci;
    }
    return u + p->kp * err + p->ki * (*integ);
}

/*
 * The position loop of Vitro-Media-Lab/Cricut-Maker-Servo, core/servo.c servo_update() (MIT,
 * Copyright (c) Elijah Davis), ported to float with the same units and the same rules:
 *   u = Kp e + I + Kd de(filtered) + Kff v + Kaff a + Kfc sgn(v)
 *   I += Ki e dt, limited to +-Imax, frozen while the output is saturated the way e pushes;
 *   at rest (v = 0) a deadband with hysteresis (in at db when also still, out at 2 db) gives
 *   0 = brake and clears I; at rest outside it for 300 ms it lets go until the error changes
 *   by more than 2 db + 1 count (a motor held by friction a few counts short stops hunting).
 * Differences: Kfc ramps in over the first 1/16 count/ms as there, but in float; the
 * acceleration used for Kaff is limited to twice the profile's acceleration, because our
 * path turns sharp corners at creep speed and the step in the reference speed there would
 * kick the motor for one tick (vitro-servo limits corners with its junction deviation).
 */
static float servo_axis_pid(const hal_servo_pid_t *g, pid_state_t *s, float vref, float err,
                            float amax, int *hold)
{
    float de, acc, u, total, lim, ae;
    int at_rest = (vref == 0.0f);

    if (!s->primed) { s->e_prev = err; s->v_prev = vref; s->primed = 1; }
    de = err - s->e_prev;
    s->e_prev = err;
    s->d_filt += (de - s->d_filt) * 0.25f;
    acc = vref - s->v_prev;
    s->v_prev = vref;
    if (acc > amax) acc = amax;
    if (acc < -amax) acc = -amax;

    ae = (err < 0.0f) ? -err : err;
    if (at_rest && g->db > 0.0f)
    {
        if (s->in_db) { if (ae > 2.0f * g->db) s->in_db = 0; }
        else if (ae <= g->db && ((de < 0.0f) ? -de : de) <= g->db) s->in_db = 1;
    }
    else
    {
        s->in_db = 0;
    }
    if (!at_rest)
    {
        s->let_go = 0;
        s->rest_ticks = 0;
    }
    else if (s->let_go)
    {
        float d = err - s->e_let;
        if (((d < 0.0f) ? -d : d) > 2.0f * g->db + 1.0f) { s->let_go = 0; s->rest_ticks = 0; }
    }
    else if (s->in_db)
    {
        s->rest_ticks = 0;
    }
    else if (++s->rest_ticks >= 300)
    {
        s->let_go = 1;
        s->e_let = err;
    }
    *hold = (s->in_db || s->let_go) ? 1 : 0;
    if (*hold)
    {
        s->integ = 0.0f;
        return 0.0f;
    }

    u = g->kp * err + g->kd * s->d_filt + g->kff * vref + g->kaff * acc;
    if (!at_rest && g->kfc > 0.0f)
    {
        float r = vref * 16.0f;           /* full friction from 1/16 count/ms on */
        if (r > 1.0f) r = 1.0f;
        if (r < -1.0f) r = -1.0f;
        u += g->kfc * r;
    }
    total = u + s->integ;
    if (!((total > SERVO_UMAX && err > 0.0f) || (total < -SERVO_UMAX && err < 0.0f)))
    {
        s->integ += g->ki * err * 0.001f;
        lim = g->imax;
        if (s->integ > lim) s->integ = lim;
        if (s->integ < -lim) s->integ = -lim;
    }
    return total;
}

/* Brake both axes and give the old burst drive its speed and position bookkeeping back. */
static void servo_release(void)
{
    hal_motor_set_direction(&HAL_MOTOR_X, HAL_MOTOR_STOP);
    hal_motor_set_direction(&HAL_MOTOR_Y, HAL_MOTOR_STOP);
    HAL_MOTOR_X.rel_pos_th = HAL_MOTOR_X.rel_pos;
    HAL_MOTOR_Y.rel_pos_th = HAL_MOTOR_Y.rel_pos;
    hal_motor_set_speed(&HAL_MOTOR_X, (uint32_t)sv.sp_x);
    hal_motor_set_speed(&HAL_MOTOR_Y, (uint32_t)sv.sp_y);
}

static void servo_finish(int result)
{
    sv.result = result;
    if (result != 1)
    {
        /* Fault: drop the queue, the planner side discards the blocks it handed over. */
        sv.qt = sv.qh;
        sv.fault = result;
        sv.synced = false;
    }
    sv.done += sv.unrep;
    sv.unrep = 0;
    servo_release();
    sv.active = false;
}

void hal_servo_tick(void)
{
    float px, py, ex, ey, rx, ry, vrx, vry, rem, decel, fl, f;
    sv_seg_t *g;

    if (!sv.active) return;

    if (sv.qt != sv.qh)
    {
        g = &sv_q[sv.qt];
        rem = g->len - sv.s;
        decel = (sv.vs * sv.vs - g->ve2) / (2.0f * g->a);
        if ((sv.vs * sv.vs > g->ve2) && (rem <= decel))
        {
            sv.vs -= g->a * 0.001f;
            fl = (g->ve2 > SERVO_CREEP * SERVO_CREEP) ? sqrtf(g->ve2) : SERVO_CREEP;
            if (sv.vs < fl) sv.vs = fl;
        }
        else if (sv.vs < g->v)
        {
            sv.vs += g->a * 0.001f;
            if (sv.vs > g->v) sv.vs = g->v;
        }
        sv.s += sv.vs * 0.001f;
        while (sv.s >= g->len)
        {
            sv.s -= g->len;
            sv.ox += g->dx;
            sv.oy += g->dy;
            sv.unrep++;
            sv.qt = (uint8_t)((sv.qt + 1) % SERVO_Q);
            if (sv.qt == sv.qh)
            {
                sv.s = 0.0f;
                sv.vs = 0.0f;
                break;
            }
            g = &sv_q[sv.qt];
            sv.done += sv.unrep;     /* the next segment is already running: report these */
            sv.unrep = 0;
            if (sv.vs > g->v) sv.vs = g->v;
        }
    }
    else
    {
        sv.vs = 0.0f;
    }

    if (sv.qt != sv.qh)
    {
        g = &sv_q[sv.qt];
        f = sv.s / g->len;
        rx = sv.ox + g->dx * f;
        ry = sv.oy + g->dy * f;
        vrx = g->ux * sv.vs * (0.001f * HAL_X_COUNTS_PER_MM);   /* counts per ms */
        vry = g->uy * sv.vs * (0.001f * HAL_Y_COUNTS_PER_MM);
    }
    else
    {
        rx = sv.ox;
        ry = sv.oy;
        vrx = 0.0f;
        vry = 0.0f;
    }

    /* Measured position, CCW command direction positive. */
    px = (float)(-HAL_MOTOR_X.rel_pos);
    py = (float)(-HAL_MOTOR_Y.rel_pos);
    ex = rx - px;
    ey = ry - py;

    if (hal_servo_job_enabled == 2)
    {
        /* Vitro PID ($VM=2); reference acceleration limited to twice the profile's */
        float ax = 2.0f * hal_servo_lim.ax * HAL_X_COUNTS_PER_MM * 1e-6f, ay = 2.0f * hal_servo_lim.ay * HAL_Y_COUNTS_PER_MM * 1e-6f;
        sv.ux = servo_axis_pid(&HAL_PID_X, &pid_x, vrx, ex, ax, &sv.hold_x);
        sv.uy = servo_axis_pid(&HAL_PID_Y, &pid_y, vry, ey, ay, &sv.hold_y);
    }
    else
    {
        sv.ux = servo_axis(&HAL_SERVO_X, vrx, ex, &sv.ix, &sv.hold_x);
        sv.uy = servo_axis(&HAL_SERVO_Y, vry, ey, &sv.iy, &sv.hold_y);
    }
    servo_drive(&HAL_MOTOR_X, &sv.dir_x, sv.ux);
    servo_drive(&HAL_MOTOR_Y, &sv.dir_y, sv.uy);

    if (sv.logging && ((sv.t % sv.dec) == 0) && (sv.log_n < HAL_SERVO_LOG_MAX))
    {
        sv_log[0][sv.log_n] = (int16_t)(px - sv.lx0);
        sv_log[1][sv.log_n] = (int16_t)(py - sv.ly0);
        sv_log[2][sv.log_n] = (int16_t)(sv.ux * 10.0f);
        sv_log[3][sv.log_n] = (int16_t)(sv.uy * 10.0f);
        sv.log_n++;
    }
    if (sv.jlog && !sv.logging)
    {
        float ax = (ex < 0.0f) ? -ex : ex, ay = (ey < 0.0f) ? -ey : ey;
        sv.jsx += ex; sv.jsy += ey;
        if (ax > sv.jmx) sv.jmx = ax;
        if (ay > sv.jmy) sv.jmy = ay;
        if (++sv.jt >= 50)
        {
            if (sv.log_n < HAL_SERVO_LOG_MAX)
            {
                sv_log[0][sv.log_n] = (int16_t)(sv.jsx / 50.0f);
                sv_log[1][sv.log_n] = (int16_t)(sv.jsy / 50.0f);
                sv_log[2][sv.log_n] = (int16_t)sv.jmx;
                sv_log[3][sv.log_n] = (int16_t)sv.jmy;
                sv.log_n++;
            }
            sv.jt = 0; sv.jsx = 0.0f; sv.jsy = 0.0f; sv.jmx = 0.0f; sv.jmy = 0.0f;
        }
    }
    sv.t++;

    /* Supervision: following error (also catches a stalled axis). */
    if (((ex < 0.0f) ? -ex : ex) > SERVO_ERR_ABORT || ((ey < 0.0f) ? -ey : ey) > SERVO_ERR_ABORT)
    {
        servo_finish(2);
        return;
    }

    /* Queue empty: finished once both axes rest inside their dead zones. */
    if (sv.qt == sv.qh)
    {
        sv.hold_ticks++;
        if (sv.hold_x && sv.hold_y) sv.ok_ticks++; else sv.ok_ticks = 0;
        if (sv.ok_ticks >= 30 || sv.hold_ticks >= 500)
        {
            servo_finish(1);
        }
    }
    else
    {
        sv.ok_ticks = 0;
        sv.hold_ticks = 0;
    }
}

bool hal_servo_can_push(void)
{
    if (((sv.qh + 1) % SERVO_Q) == sv.qt) return false;
    if (!sv.active)
    {
        if (HAL_MOTOR_X.state != HAL_MOTOR_IDLE || HAL_MOTOR_Y.state != HAL_MOTOR_IDLE) return false;
    }
    return true;
}

/* Queue a straight segment (counts, CCW positive) at v mm/s. Start the drive if it rests. */
void hal_servo_push(float dx, float dy, float v_mm_s)
{
    float lx = dx / HAL_X_COUNTS_PER_MM;
    float ly = dy / HAL_Y_COUNTS_PER_MM;
    float len = sqrtf(lx * lx + ly * ly);
    float c, c2, c4, vm, cand, a_seg;
    uint8_t i, nx, h;
    sv_seg_t *g;
    sv_seg_t *p;
    uint32_t irq;

    if (len < 0.001f) return;
    {
        /* 1.5.0: each axis within its own speed limit, the path within both accelerations */
        float aux = fabsf(lx) / len, auy = fabsf(ly) / len;
        if (aux > 1e-6f && v_mm_s * aux > hal_servo_lim.vx) v_mm_s = hal_servo_lim.vx / aux;
        if (auy > 1e-6f && v_mm_s * auy > hal_servo_lim.vy) v_mm_s = hal_servo_lim.vy / auy;
        a_seg = hal_servo_lim.ax + hal_servo_lim.ay;
        if (aux > 1e-6f && hal_servo_lim.ax / aux < a_seg) a_seg = hal_servo_lim.ax / aux;
        if (auy > 1e-6f && hal_servo_lim.ay / auy < a_seg) a_seg = hal_servo_lim.ay / auy;
        if (sv.a > 0.0f) a_seg = sv.a;     /* $VS test move: its own acceleration */
    }
    if (v_mm_s < SERVO_CREEP) v_mm_s = SERVO_CREEP;
    if (!sv.active)
    {
        hal_motor_enable_encoder(&HAL_MOTOR_X, true);
        hal_motor_enable_encoder(&HAL_MOTOR_Y, true);
    }

    irq = (uint32_t)__builtin_disable_interrupts();
    h = sv.qh;
    g = &sv_q[h];
    g->dx = dx; g->dy = dy; g->len = len; g->v = v_mm_s; g->a = a_seg;
    g->ux = lx / len; g->uy = ly / len;
    g->vj2 = 0.0f; g->ve2 = 0.0f;
    if (sv.qt != h)
    {
        /* Junction speed with the previous segment: falls quickly with the corner angle. */
        i = (uint8_t)((h + SERVO_Q - 1) % SERVO_Q);
        p = &sv_q[i];
        c = p->ux * g->ux + p->uy * g->uy;
        vm = (p->v < g->v) ? p->v : g->v;
        if (c > 0.0f)
        {
            c2 = c * c; c4 = c2 * c2;
            p->vj2 = vm * vm * c4 * c4;
        }
        else
        {
            p->vj2 = 0.0f;
        }
        /* Backward pass: every segment must be able to brake down to the limit of its successor. */
        nx = h;
        for (;;)
        {
            cand = sv_q[nx].ve2 + 2.0f * sv_q[nx].a * sv_q[nx].len;
            sv_q[i].ve2 = (sv_q[i].vj2 < cand) ? sv_q[i].vj2 : cand;
            if (i == sv.qt) break;
            nx = i;
            i = (uint8_t)((i + SERVO_Q - 1) % SERVO_Q);
        }
    }
    sv.qh = (uint8_t)((h + 1) % SERVO_Q);

    if (!sv.active)
    {
        float mx = (float)(-HAL_MOTOR_X.rel_pos);
        float my = (float)(-HAL_MOTOR_Y.rel_pos);
        float ddx = mx - sv.ox, ddy = my - sv.oy;
        if (!sv.synced || ddx > SERVO_RESYNC || ddx < -SERVO_RESYNC || ddy > SERVO_RESYNC || ddy < -SERVO_RESYNC)
        {
            sv.ox = mx;
            sv.oy = my;
            sv.synced = true;
        }
        sv.lx0 = sv.ox; sv.ly0 = sv.oy;
        sv.s = 0.0f; sv.vs = 0.0f; sv.ix = 0.0f; sv.iy = 0.0f;
        memset(&pid_x, 0, sizeof pid_x);
        memset(&pid_y, 0, sizeof pid_y);
        sv.t = 0; sv.ok_ticks = 0; sv.hold_ticks = 0;
        sv.dir_x = 0; sv.dir_y = 0; sv.hold_x = 0; sv.hold_y = 0; sv.ux = 0.0f; sv.uy = 0.0f;
        sv.unrep = 0;
        sv.sp_x = HAL_MOTOR_X.speed;
        sv.sp_y = HAL_MOTOR_Y.speed;
        sv.result = 0;
        sv.active = true;
    }
    if (irq & 1u) __builtin_enable_interrupts();
}

/* Number of finished segments since the last call. */
int hal_servo_take_done(void)
{
    int n;
    uint32_t irq = (uint32_t)__builtin_disable_interrupts();
    n = sv.done;
    sv.done = 0;
    if (irq & 1u) __builtin_enable_interrupts();
    return n;
}

/* Fault code (2 = following error) since the last call, else 0. */
int hal_servo_take_fault(void)
{
    int n = sv.fault;
    sv.fault = 0;
    return n;
}

/* Job log: per 50 ms of driving, mean and maximum following error of X and Y (counts). */
void hal_servo_joblog(int on)
{
    sv.jlog = false;
    sv.log_n = 0; sv.jt = 0; sv.jsx = 0.0f; sv.jsy = 0.0f; sv.jmx = 0.0f; sv.jmy = 0.0f;
    sv.jlog = (on != 0);
}

int hal_servo_log_count(void)
{
    return sv.log_n;
}

bool hal_servo_active(void)
{
    return sv.active;
}

/* Stop at once and forget the queue (reset, abort). */
void hal_servo_abort(void)
{
    uint32_t irq = (uint32_t)__builtin_disable_interrupts();
    bool was = sv.active;
    sv.active = false;
    sv.qt = sv.qh;
    sv.done = 0;
    sv.unrep = 0;
    sv.synced = false;
    if (was) servo_release();
    if (irq & 1u) __builtin_enable_interrupts();
}

int hal_servo_run(float dx, float dy, float v_mm_s, float a_mm_s2, int *n_out, int *dec_out, int *time_ms)
{
    float lx = dx / HAL_X_COUNTS_PER_MM;
    float ly = dy / HAL_Y_COUNTS_PER_MM;
    float L = sqrtf(lx * lx + ly * ly);
    int total_est, res;
    uint32_t t0;

    if (L < 0.01f) return -1;
    if (sv.active || !hal_servo_can_push()) return -1;

    total_est = (int)(1000.0f * (L / v_mm_s + v_mm_s / a_mm_s2)) + 300;
    sv.dec = (total_est + HAL_SERVO_LOG_MAX - 1) / HAL_SERVO_LOG_MAX;
    if (sv.dec < 1) sv.dec = 1;
    sv.log_n = 0;
    sv.a = a_mm_s2;
    sv.logging = true;
    sv.done = 0;
    sv.fault = 0;

    t0 = timer_get_ms();
    hal_servo_push(dx, dy, v_mm_s);
    while (sv.active && ((timer_get_ms() - t0) < SERVO_MAX_MS)) { }
    if (sv.active)
    {
        hal_servo_abort();
        sv.result = 4;
    }
    res = sv.result;
    *time_ms = (int)(timer_get_ms() - t0);

    sv.logging = false;
    sv.a = 0.0f;
    sv.done = 0;
    sv.fault = 0;
    *n_out = sv.log_n;
    *dec_out = sv.dec;
    return res;
}

void hal_motor_stop(hal_motor_driver_t *motor)
{
    /* Stop motor. */
    hal_motor_set_direction(motor, HAL_MOTOR_STOP);
    motor->state = HAL_MOTOR_IDLE;
}

void hal_motor_driver_init(void)
{
    /* Force RG6, RG7, RG8 and RG9 to digital I/O. */
    ANSELGbits.ANSG6 = 0;
    ANSELGbits.ANSG7 = 0;
    ANSELGbits.ANSG8 = 0;
    ANSELGbits.ANSG9 = 0;
    
    /* Enable pull-downs on encoders input. */
    CNPDG = 0xF3CF;
    
    /* Enable encoder for X axis. */
    //hal_motor_enable_encoder(&HAL_MOTOR_X, true);
    HAL_MOTOR_X.grbl_axis = X_AXIS;
    HAL_MOTOR_Y.grbl_axis = Y_AXIS;
    HAL_MOTOR_TOOL1.grbl_axis = Z_AXIS;
    HAL_MOTOR_TOOL2.grbl_axis = Z_AXIS;
    
    /* Enable IEC1<18> (Change notification for Port G) */
    IEC1bits.CNGIE = 1;
    IFS1bits.CNGIF = 0;
}

void hal_motor_driver_deinit(void)
{
    /* Stop PWM timer. */
    hal_motor_pwm_deinit();
}

/** Called every 1ms. */

void hal_motor_stall_detection(hal_motor_driver_t *motor)
{
    if (motor->state == HAL_MOTOR_DRIVEN)
    {
#if 0
        if (!motor->wd_armed)
        {
            if (motor->current_steps != 0)
            {
                /* First pass, keep track of current steps and arm motor watchdog. */
                motor->wd_prev_steps = motor->current_steps;
                motor->wd_armed = true;
                
                /* We are not hitting any hard limit. */
                limits_set_state(motor->grbl_axis, false);
            }
        }
        else 
#endif    
        if ((motor->current_steps == motor->wd_prev_steps) && motor->wd_armed)
        {
            //if (motor->wd_stall_counter < 5)
            //{
            //    motor->wd_stall_counter++;
            //}
            //else
            {
                //printString("motor stalled !\r\n");
                
                /* Watchdog is armed and motor is stalled. First, cut motor. */
                hal_motor_set_direction(motor, HAL_MOTOR_STOP);
                motor->state = HAL_MOTOR_IDLE;
                
                motor->wd_armed = false;

                /* Tell GRBL we hit an hard limit. */
                limits_set_state(motor->grbl_axis, true);
            }
            
        } else {
            motor->wd_prev_steps = motor->current_steps;
            motor->wd_stall_counter = 0;
        }
    }   
}

void hal_motor_safety_checks(void)
{
    /* Apply safety checks on all motors. */
    hal_motor_stall_detection(&HAL_MOTOR_X);
    hal_motor_stall_detection(&HAL_MOTOR_Y);
    hal_motor_stall_detection(&HAL_MOTOR_TOOL1);
    hal_motor_stall_detection(&HAL_MOTOR_TOOL2);
}

void hal_motor_set_manual(hal_motor_driver_t *motor, bool manual_mode)
{
    motor->manual = manual_mode;
}
