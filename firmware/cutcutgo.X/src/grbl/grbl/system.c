/*
  system.c - Handles system level commands and real-time processes
  Part of Grbl

  Copyright (c) 2014-2016 Sungeun K. Jeon for Gnea Research LLC

  Grbl is free software: you can redistribute it and/or modify
  it under the terms of the GNU General Public License as published by
  the Free Software Foundation, either version 3 of the License, or
  (at your option) any later version.

  Grbl is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  GNU General Public License for more details.

  You should have received a copy of the GNU General Public License
  along with Grbl.  If not, see <http://www.gnu.org/licenses/>.
*/

#include "grbl.h"
#include "config/cutcutgo/peripheral/evic/plib_evic.h"


void system_init()
{
#if 0 /* AVR */
  CONTROL_DDR &= ~(CONTROL_MASK); // Configure as input pins
  #ifdef DISABLE_CONTROL_PIN_PULL_UP
    CONTROL_PORT &= ~(CONTROL_MASK); // Normal low operation. Requires external pull-down.
  #else
    CONTROL_PORT |= CONTROL_MASK;   // Enable internal pull-up resistors. Normal high operation.
  #endif
  CONTROL_PCMSK |= CONTROL_MASK;  // Enable specific pins of the Pin Change Interrupt
  PCICR |= (1 << CONTROL_INT);   // Enable Pin Change Interrupt
#endif /* AVR */ 
}


// Returns control pin state as a uint8 bitfield. Each bit indicates the input pin state, where
// triggered is 1 and not triggered is 0. Invert mask is applied. Bitfield organization is
// defined by the CONTROL_PIN_INDEX in the header file.
uint8_t system_control_get_state()
{
  uint8_t control_state = 0;
#if 0 /* AVR */
  uint8_t pin = (CONTROL_PIN & CONTROL_MASK) ^ CONTROL_MASK;
  #ifdef INVERT_CONTROL_PIN_MASK
    pin ^= INVERT_CONTROL_PIN_MASK;
  #endif
  if (pin) {
    #ifdef ENABLE_SAFETY_DOOR_INPUT_PIN
      if (bit_istrue(pin,(1<<CONTROL_SAFETY_DOOR_BIT))) { control_state |= CONTROL_PIN_INDEX_SAFETY_DOOR; }
    #else
      if (bit_istrue(pin,(1<<CONTROL_FEED_HOLD_BIT))) { control_state |= CONTROL_PIN_INDEX_FEED_HOLD; }
    #endif
    if (bit_istrue(pin,(1<<CONTROL_RESET_BIT))) { control_state |= CONTROL_PIN_INDEX_RESET; }
    if (bit_istrue(pin,(1<<CONTROL_CYCLE_START_BIT))) { control_state |= CONTROL_PIN_INDEX_CYCLE_START; }
  }
#endif /* AVR */
  return(control_state);
}


// Pin change interrupt for pin-out commands, i.e. cycle start, feed hold, and reset. Sets
// only the realtime command execute variable to have the main program execute these when
// its ready. This works exactly like the character-based realtime commands when picked off
// directly from the incoming serial data stream.
#if 0 /* AVR */
ISR(CONTROL_INT_vect)
{
  uint8_t pin = system_control_get_state();
  if (pin) {
    if (bit_istrue(pin,CONTROL_PIN_INDEX_RESET)) {
      mc_reset();
    }
    if (bit_istrue(pin,CONTROL_PIN_INDEX_CYCLE_START)) {
      bit_true(sys_rt_exec_state, EXEC_CYCLE_START);
    }
    #ifndef ENABLE_SAFETY_DOOR_INPUT_PIN
      if (bit_istrue(pin,CONTROL_PIN_INDEX_FEED_HOLD)) {
        bit_true(sys_rt_exec_state, EXEC_FEED_HOLD);
    #else
      if (bit_istrue(pin,CONTROL_PIN_INDEX_SAFETY_DOOR)) {
        bit_true(sys_rt_exec_state, EXEC_SAFETY_DOOR);
    #endif
    }
  }
}
#endif /* AVR */


// Returns if safety door is ajar(T) or closed(F), based on pin state.
uint8_t system_check_safety_door_ajar()
{
  #ifdef ENABLE_SAFETY_DOOR_INPUT_PIN
    return(system_control_get_state() & CONTROL_PIN_INDEX_SAFETY_DOOR);
  #else
    return(false); // Input pin not enabled, so just return that it's closed.
  #endif
}


// Executes user startup script, if stored.
void system_execute_startup(char *line)
{
  uint8_t n;
  for (n=0; n < N_STARTUP_LINE; n++) {
    if (!(settings_read_startup_line(n, line))) {
      line[0] = 0;
      report_execute_startup_message(line,STATUS_SETTING_READ_FAIL);
    } else {
      if (line[0] != 0) {
        uint8_t status_code = gc_execute_line(line);
        report_execute_startup_message(line,status_code);
      }
    }
  }
}


// Directs and executes one line of formatted input from protocol_process. While mostly
// incoming streaming g-code blocks, this also executes Grbl internal commands, such as
// settings, initiating the homing cycle, and toggling switch states. This differs from
// the realtime command module by being susceptible to when Grbl is ready to execute the
// next line during a cycle, so for switches like block delete, the switch only effects
// the lines that are processed afterward, not necessarily real-time during a cycle,
// since there are motions already stored in the buffer. However, this 'lag' should not
// be an issue, since these commands are not typically used during a cycle.
uint8_t system_execute_line(char *line)
{
  uint8_t char_counter = 1;
  uint8_t helper_var = 0; // Helper variable
  float parameter, value;
  switch( line[char_counter] ) {
    case 0 : report_grbl_help(); break;
    case 'J' : // Jogging
      // Execute only if in IDLE or JOG states.
      if (sys.state != STATE_IDLE && sys.state != STATE_JOG) { return(STATUS_IDLE_ERROR); }
      if(line[2] != '=') { return(STATUS_INVALID_STATEMENT); }
      return(gc_execute_line(line)); // NOTE: $J= is ignored inside g-code parser and used to detect jog motions.
      break;
    case '$': case 'G': case 'C': case 'X':
      if ( line[2] != 0 ) { return(STATUS_INVALID_STATEMENT); }
      switch( line[1] ) {
        case '$' : // Prints Grbl settings
          if ( sys.state & (STATE_CYCLE | STATE_HOLD) ) { return(STATUS_IDLE_ERROR); } // Block during cycle. Takes too long to print.
          else { report_grbl_settings(); }
          break;
        case 'G' : // Prints gcode parser state
          // TODO: Move this to realtime commands for GUIs to request this data during suspend-state.
          report_gcode_modes();
          break;
        case 'C' : // Set check g-code mode [IDLE/CHECK]
          // Perform reset when toggling off. Check g-code mode should only work if Grbl
          // is idle and ready, regardless of alarm locks. This is mainly to keep things
          // simple and consistent.
          if ( sys.state == STATE_CHECK_MODE ) {
            mc_reset();
            report_feedback_message(MESSAGE_DISABLED);
          } else {
            if (sys.state) { return(STATUS_IDLE_ERROR); } // Requires no alarm mode.
            sys.state = STATE_CHECK_MODE;
            report_feedback_message(MESSAGE_ENABLED);
          }
          break;
        case 'X' : // Disable alarm lock [ALARM]
          if (sys.state == STATE_ALARM) {
            // Block if safety door is ajar.
            if (system_check_safety_door_ajar()) { return(STATUS_CHECK_DOOR); }
            report_feedback_message(MESSAGE_ALARM_UNLOCK);
            sys.state = STATE_IDLE;
            // Don't run startup script. Prevents stored moves in startup from causing accidents.
          } // Otherwise, no effect.
          break;
      }
      break;
    default :
      // Block any system command that requires the state as IDLE/ALARM. (i.e. EEPROM, homing)
      if ( !(sys.state == STATE_IDLE || sys.state == STATE_ALARM) ) { return(STATUS_IDLE_ERROR); }
      switch( line[1] ) {
        case '#' : // Print Grbl NGC parameters
          if ( line[2] != 0 ) { return(STATUS_INVALID_STATEMENT); }
          else { report_ngc_parameters(); }
          break;
        case 'H' : // Perform homing cycle [IDLE/ALARM]
          if (bit_isfalse(settings.flags,BITFLAG_HOMING_ENABLE)) {return(STATUS_SETTING_DISABLED); }
          if (system_check_safety_door_ajar()) { return(STATUS_CHECK_DOOR); } // Block if safety door is ajar.
          sys.state = STATE_HOMING; // Set system state variable
          if (line[2] == 0) {
            mc_homing_cycle(HOMING_CYCLE_ALL);
          #ifdef HOMING_SINGLE_AXIS_COMMANDS
            } else if (line[3] == 0) {
              switch (line[2]) {
                case 'X': mc_homing_cycle(HOMING_CYCLE_X); break;
                case 'Y': mc_homing_cycle(HOMING_CYCLE_Y); break;
                case 'Z': mc_homing_cycle(HOMING_CYCLE_Z); break;
                default: return(STATUS_INVALID_STATEMENT);
              }
          #endif
          } else { return(STATUS_INVALID_STATEMENT); }
          if (!sys.abort) {  // Execute startup scripts after successful homing.
            sys.state = STATE_IDLE; // Set to IDLE when complete.
            st_go_idle(); // Set steppers to the settings idle state before returning.
            if (line[2] == 0) { system_execute_startup(line); }
          }
          break;
        case 'S' : // Puts Grbl to sleep [IDLE/ALARM]
          if ((line[2] != 'L') || (line[3] != 'P') || (line[4] != 0)) { return(STATUS_INVALID_STATEMENT); }
          system_set_exec_state_flag(EXEC_SLEEP); // Set to execute sleep mode immediately
          break;
        case 'M' : // Diagnostics: $MID=mode,speed,dir,run_ms,total_ms  (X motor only, IDLE)
          {
            float v[5];
            int k, n, axis_sel = 0;
            const int16_t *smp;
            if ((line[2] != 'I') || (line[3] != 'D') || (line[4] != '=')) { return(STATUS_INVALID_STATEMENT); }
            if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); }
            char_counter = 5;
            for (k = 0; k < 5; k++) {
              if (!read_float(line, &char_counter, &v[k])) { return(STATUS_BAD_NUMBER_FORMAT); }
              if (line[char_counter] == ',') { char_counter++; }
            }
            if (((int)v[0] != 0 && (int)v[0] != 1) || v[1] < 800 || v[1] > 2300 ||
                ((int)v[2] != 1 && (int)v[2] != -1) || v[3] < 1 || v[3] > 200 || v[4] < 20 || v[4] > HAL_MOTOR_ID_MAX) {
              return(STATUS_INVALID_STATEMENT);
            }
            // dir +1 = positive X (CCW as in the stepper loop), -1 = negative X (CW)
            if (line[char_counter] != 0) { // optional 6th parameter: axis (0 = X, 1 = Y)
              float axisf;
              if (read_float(line, &char_counter, &axisf)) { axis_sel = ((int)axisf == 1) ? 1 : 0; }
            }
            n = hal_motor_identify((axis_sel == 1) ? &HAL_MOTOR_Y : &HAL_MOTOR_X, (int)v[0], (uint32_t)v[1],
                                   ((int)v[2] > 0) ? HAL_MOTOR_DIR_CCW : HAL_MOTOR_DIR_CW, (int)v[3], (int)v[4]);
            if (n < 0) { return(STATUS_IDLE_ERROR); }
            smp = hal_motor_identify_samples();
            printPgmString("[MID:");
            printInteger((long)v[0]); printPgmString(","); printInteger((long)v[1]); printPgmString(",");
            printInteger((long)v[2]); printPgmString(","); printInteger((long)v[3]); printPgmString(",");
            printInteger((long)n); printPgmString("]\r\n");
            for (k = 0; k < n; k++) {
              if ((k % 20) == 0) { printPgmString("[S:"); }
              printInteger((long)smp[k]);
              if ((k % 20) == 19 || k == n - 1) { printPgmString("]\r\n"); } else { printPgmString(","); }
            }
          }
          break;
        case 'P' : // Diagnostics: $PUL=value,counts,period_ms,n,dir  (X motor pulse train, IDLE)
          {
            float v[5];
            int k, total, bad = 0;
            if ((line[2] == 'O') && (line[3] == 'S') && (line[4] == 0)) { // $POS: encoder position versus commanded position
              printPgmString("[POS:X rel="); printInteger((long)HAL_MOTOR_X.rel_pos);
              printPgmString(" th="); printInteger((long)HAL_MOTOR_X.rel_pos_th);
              printPgmString(" Y rel="); printInteger((long)HAL_MOTOR_Y.rel_pos);
              printPgmString(" th="); printInteger((long)HAL_MOTOR_Y.rel_pos_th);
              printPgmString("]\r\n");
              break;
            }
            if ((line[2] != 'U') || (line[3] != 'L') || (line[4] != '=')) { return(STATUS_INVALID_STATEMENT); }
            if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); }
            char_counter = 5;
            for (k = 0; k < 5; k++) {
              if (!read_float(line, &char_counter, &v[k])) { return(STATUS_BAD_NUMBER_FORMAT); }
              if (line[char_counter] == ',') { char_counter++; }
            }
            if (v[0] < 800 || v[0] > 2300 || v[1] < 2 || v[1] > 24 || v[2] < 8 || v[2] > 200 ||
                v[3] < 1 || v[3] > 300 || (v[2] * v[3]) > 3000 || ((int)v[4] != 1 && (int)v[4] != -1)) {
              return(STATUS_INVALID_STATEMENT);
            }
            total = hal_motor_pulse_train(&HAL_MOTOR_X, (uint32_t)v[0], (int)v[1],
                                          ((int)v[4] > 0) ? HAL_MOTOR_DIR_CCW : HAL_MOTOR_DIR_CW,
                                          (int)v[2], (int)v[3], &bad);
            if (total < 0) { return(STATUS_IDLE_ERROR); }
            printPgmString("[PUL:");
            printInteger((long)v[0]); printPgmString(","); printInteger((long)v[1]); printPgmString(",");
            printInteger((long)v[2]); printPgmString(","); printInteger((long)v[3]); printPgmString(",");
            printInteger((long)v[4]); printPgmString(" moved="); printInteger((long)total);
            printPgmString(" incomplete="); printInteger((long)bad); printPgmString("]\r\n");
          }
          break;
        case 'V' : // Servo experiments: $VP=d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy   $VS=dx,dy,v_mm_s,acc_mm_s2
          {
            float v[8];
            int k;
            if ((line[2] != 'P' && line[2] != 'S' && line[2] != 'M' && line[2] != 'Q' && line[2] != 'T' && line[2] != 'F' && line[2] != 'D') || (line[3] != '=')) { return(STATUS_INVALID_STATEMENT); }
            if (line[2] == 'D') { /* $VD=kdx,kdy: speed damping */
              float kv[2];
              char_counter = 4;
              if (!read_float(line, &char_counter, &kv[0])) { return(STATUS_BAD_NUMBER_FORMAT); }
              if (line[char_counter] == ',') { char_counter++; }
              if (!read_float(line, &char_counter, &kv[1])) { return(STATUS_BAD_NUMBER_FORMAT); }
              HAL_SERVO_X.kd = kv[0]; HAL_SERVO_Y.kd = kv[1];
              printPgmString("[VD:"); printFloat(kv[0], 2); printPgmString(","); printFloat(kv[1], 2); printPgmString("]\r\n");
              break;
            }
            if (line[2] == 'F') { /* $VF=factor: job speed factor (0.5..2) on the programmed feed rate */
              float fv;
              char_counter = 4;
              if (!read_float(line, &char_counter, &fv)) { return(STATUS_BAD_NUMBER_FORMAT); }
              if (fv < 0.5f || fv > 2.0f) { return(STATUS_INVALID_STATEMENT); }
              hal_servo_vscale = fv;
              printPgmString("[VF:"); printFloat(fv, 2); printPgmString("]\r\n");
              break;
            }
            if (line[2] == 'Q') { /* $VQ=0|1: pulsed drive below the dead band off/on */
              hal_servo_pulse = (line[4] == '0') ? 0 : 1;
              printPgmString("[VQ:"); printInteger((long)hal_servo_pulse); printPgmString("]\r\n");
              break;
            }
            if (line[2] == 'T') { /* $VT=1 start job log, $VT=0 stop and print it */
              if (line[4] == '0') {
                int n = hal_servo_log_count(), w;
                const int16_t *lg;
                hal_servo_joblog(0);
                printPgmString("[VT:n="); printInteger((long)n); printPgmString(" window=200ms]\r\n");
                for (w = 0; w < 4; w++) {
                  lg = hal_servo_log(w);
                  for (k = 0; k < n; k++) {
                    if ((k % 25) == 0) { printPgmString((w == 0) ? "[EXMEAN:" : (w == 1) ? "[EYMEAN:" : (w == 2) ? "[EXMAX:" : "[EYMAX:"); }
                    printInteger((long)lg[k]);
                    if ((k % 25) == 24 || k == n - 1) { printPgmString("]\r\n"); } else { printPgmString(","); }
                  }
                }
              } else {
                hal_servo_joblog(1);
                printPgmString("[VT:on]\r\n");
              }
              break;
            }
            if (line[2] == 'M') { /* $VM=0|1: jobs use the servo drive (1) or the old burst drive (0) */
              hal_servo_job_enabled = (line[4] == '0') ? 0 : 1;
              printPgmString("[VM:"); printInteger((long)hal_servo_job_enabled); printPgmString("]\r\n");
              break;
            }
            if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); }
            helper_var = (line[2] == 'P') ? 8 : 4;
            char_counter = 4;
            for (k = 0; k < helper_var; k++) {
              if (!read_float(line, &char_counter, &v[k])) { return(STATUS_BAD_NUMBER_FORMAT); }
              if (line[char_counter] == ',') { char_counter++; }
            }
            if (line[2] == 'P') {
              HAL_SERVO_X.d0 = v[0]; HAL_SERVO_X.kff = v[1]; HAL_SERVO_X.kp = v[2]; HAL_SERVO_X.ki = v[3];
              HAL_SERVO_Y.d0 = v[4]; HAL_SERVO_Y.kff = v[5]; HAL_SERVO_Y.kp = v[6]; HAL_SERVO_Y.ki = v[7];
              printPgmString("[VP:");
              for (k = 0; k < 8; k++) { printFloat(v[k], 3); printPgmString((k == 7) ? "]\r\n" : ","); }
            } else {
              int res, n = 0, dec = 1, tms = 0;
              const int16_t *lg;
              if (v[2] < 2.0f || v[2] > 60.0f || v[3] < 20.0f || v[3] > 2000.0f ||
                  v[0] < -9000.0f || v[0] > 9000.0f || v[1] < -6000.0f || v[1] > 6000.0f) {
                return(STATUS_INVALID_STATEMENT);
              }
              res = hal_servo_run(v[0], v[1], v[2], v[3], &n, &dec, &tms);
              if (res < 0) { return(STATUS_IDLE_ERROR); }
              printPgmString("[VS:result="); printInteger((long)res);
              printPgmString(" n="); printInteger((long)n);
              printPgmString(" dec="); printInteger((long)dec);
              printPgmString(" ms="); printInteger((long)tms); printPgmString("]\r\n");
              for (helper_var = 0; helper_var < 4; helper_var++) {
                lg = hal_servo_log(helper_var);
                for (k = 0; k < n; k++) {
                  if ((k % 25) == 0) {
                    printPgmString((helper_var == 0) ? "[XP:" : (helper_var == 1) ? "[YP:" : (helper_var == 2) ? "[XU:" : "[YU:");
                  }
                  printInteger((long)lg[k]);
                  if ((k % 25) == 24 || k == n - 1) { printPgmString("]\r\n"); } else { printPgmString(","); }
                }
              }
            }
          }
          break;
        case 'I' : // Print or store build info. [IDLE/ALARM]
          if ( line[++char_counter] == 0 ) {
            settings_read_build_info(line);
            report_build_info(line);
          #ifdef ENABLE_BUILD_INFO_WRITE_COMMAND
            } else { // Store startup line [IDLE/ALARM]
              if(line[char_counter++] != '=') { return(STATUS_INVALID_STATEMENT); }
              helper_var = char_counter; // Set helper variable as counter to start of user info line.
              do {
                line[char_counter-helper_var] = line[char_counter];
              } while (line[char_counter++] != 0);
              settings_store_build_info(line);
          #endif
          }
          break;
        case 'R' : // Restore defaults [IDLE/ALARM]
          if ((line[2] != 'S') || (line[3] != 'T') || (line[4] != '=') || (line[6] != 0)) { return(STATUS_INVALID_STATEMENT); }
          switch (line[5]) {
            #ifdef ENABLE_RESTORE_EEPROM_DEFAULT_SETTINGS
              case '$': settings_restore(SETTINGS_RESTORE_DEFAULTS); break;
            #endif
            #ifdef ENABLE_RESTORE_EEPROM_CLEAR_PARAMETERS
              case '#': settings_restore(SETTINGS_RESTORE_PARAMETERS); break;
            #endif
            #ifdef ENABLE_RESTORE_EEPROM_WIPE_ALL
              case '*': settings_restore(SETTINGS_RESTORE_ALL); break;
            #endif
            default: return(STATUS_INVALID_STATEMENT);
          }
          report_feedback_message(MESSAGE_RESTORE_DEFAULTS);
          mc_reset(); // Force reset to ensure settings are initialized correctly.
          break;
        case 'N' : // Startup lines. [IDLE/ALARM]
          if ( line[++char_counter] == 0 ) { // Print startup lines
            for (helper_var=0; helper_var < N_STARTUP_LINE; helper_var++) {
              if (!(settings_read_startup_line(helper_var, line))) {
                report_status_message(STATUS_SETTING_READ_FAIL);
              } else {
                report_startup_line(helper_var,line);
              }
            }
            break;
          } else { // Store startup line [IDLE Only] Prevents motion during ALARM.
            if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); } // Store only when idle.
            helper_var = true;  // Set helper_var to flag storing method.
            // No break. Continues into default: to read remaining command characters.
          }
        default :  // Storing setting methods [IDLE/ALARM]
          if(!read_float(line, &char_counter, &parameter)) { return(STATUS_BAD_NUMBER_FORMAT); }
          if(line[char_counter++] != '=') { return(STATUS_INVALID_STATEMENT); }
          if (helper_var) { // Store startup line
            // Prepare sending gcode block to gcode parser by shifting all characters
            helper_var = char_counter; // Set helper variable as counter to start of gcode block
            do {
              line[char_counter-helper_var] = line[char_counter];
            } while (line[char_counter++] != 0);
            // Execute gcode block to ensure block is valid.
            helper_var = gc_execute_line(line); // Set helper_var to returned status code.
            if (helper_var) { return(helper_var); }
            else {
              helper_var = trunc(parameter); // Set helper_var to int value of parameter
              settings_store_startup_line(helper_var,line);
            }
          } else { // Store global setting.
            if(!read_float(line, &char_counter, &value)) { return(STATUS_BAD_NUMBER_FORMAT); }
            if((line[char_counter] != 0) || (parameter > 255)) { return(STATUS_INVALID_STATEMENT); }
            return(settings_store_global_setting((uint8_t)parameter, value));
          }
      }
  }
  return(STATUS_OK); // If '$' command makes it to here, then everything's ok.
}



void system_flag_wco_change()
{
  #ifdef FORCE_BUFFER_SYNC_DURING_WCO_CHANGE
    protocol_buffer_synchronize();
  #endif
  sys.report_wco_counter = 0;
}


// Returns machine position of axis 'idx'. Must be sent a 'step' array.
// NOTE: If motor steps and machine position are not in the same coordinate frame, this function
//   serves as a central place to compute the transformation.
float system_convert_axis_steps_to_mpos(int32_t *steps, uint8_t idx)
{
  float pos;
  #ifdef COREXY
    if (idx==X_AXIS) {
      pos = (float)system_convert_corexy_to_x_axis_steps(steps) / settings.steps_per_mm[idx];
    } else if (idx==Y_AXIS) {
      pos = (float)system_convert_corexy_to_y_axis_steps(steps) / settings.steps_per_mm[idx];
    } else {
      pos = steps[idx]/settings.steps_per_mm[idx];
    }
  #else
    pos = steps[idx]/settings.steps_per_mm[idx];
  #endif
  return(pos);
}


void system_convert_array_steps_to_mpos(float *position, int32_t *steps)
{
  uint8_t idx;
  for (idx=0; idx<N_AXIS; idx++) {
    position[idx] = system_convert_axis_steps_to_mpos(steps, idx);
  }
  return;
}


// CoreXY calculation only. Returns x or y-axis "steps" based on CoreXY motor steps.
#ifdef COREXY
  int32_t system_convert_corexy_to_x_axis_steps(int32_t *steps)
  {
    return( (steps[A_MOTOR] + steps[B_MOTOR])/2 );
  }
  int32_t system_convert_corexy_to_y_axis_steps(int32_t *steps)
  {
    return( (steps[A_MOTOR] - steps[B_MOTOR])/2 );
  }
#endif


// Checks and reports if target array exceeds machine travel limits.
uint8_t system_check_travel_limits(float *target)
{
  uint8_t idx;
  for (idx=0; idx<N_AXIS; idx++) {
    #ifdef HOMING_FORCE_SET_ORIGIN
      // When homing forced set origin is enabled, soft limits checks need to account for directionality.
      // NOTE: max_travel is stored as negative
      if (bit_istrue(settings.homing_dir_mask,bit(idx))) {
        if (target[idx] < 0 || target[idx] > -settings.max_travel[idx]) { return(true); }
      } else {
        if (target[idx] > 0 || target[idx] < settings.max_travel[idx]) { return(true); }
      }
    #else
      // NOTE: max_travel is stored as negative
      if (target[idx] > 0 || target[idx] < settings.max_travel[idx]) { return(true); }
    #endif
  }
  return(false);
}


// Special handlers for setting and clearing Grbl's real-time execution flags.
void system_set_exec_state_flag(uint32_t mask) {
    EVIC_INT_Disable();
    sys_rt_exec_state |= (mask);
    EVIC_INT_Enable();
}

void system_clear_exec_state_flag(uint32_t mask) {
    EVIC_INT_Disable();
    sys_rt_exec_state &= ~(mask);
    EVIC_INT_Enable();
}

void system_set_exec_alarm(uint8_t code) {
    EVIC_INT_Disable();
    sys_rt_exec_alarm = code;
    EVIC_INT_Enable();
}

void system_clear_exec_alarm() {
    EVIC_INT_Disable();
    sys_rt_exec_alarm = 0;
    EVIC_INT_Enable();
}

void system_set_exec_motion_override_flag(uint8_t mask) {
    EVIC_INT_Disable();
    sys_rt_exec_motion_override |= (mask);
    EVIC_INT_Enable();
}

void system_set_exec_accessory_override_flag(uint8_t mask) {
    EVIC_INT_Disable();
    sys_rt_exec_accessory_override |= (mask);
    EVIC_INT_Enable();
}

void system_clear_exec_motion_overrides() {
    EVIC_INT_Disable();
    sys_rt_exec_motion_override = 0;
    EVIC_INT_Enable();
}

void system_clear_exec_accessory_overrides() {
    EVIC_INT_Disable();
    sys_rt_exec_accessory_override = 0;
    EVIC_INT_Enable();
}

bool system_is_idle(void)
{
    return (sys.state == STATE_IDLE);
}
