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
/* ---------------------------------------------------------------------------
 * $IO (1.1.0): read-only diagnostics to find the carriage sensor.
 * Prints ANSEL/TRIS/PORT of ports A..G and one raw reading (0..1023) of each
 * analog input AN0..AN27. Nothing is reconfigured: pins, ANSEL and TRIS stay
 * as they are. The ADC (not used anywhere else in this firmware) is switched
 * on for the readings and off again; polled, no interrupts. Inputs whose pin
 * the firmware uses as digital (ANSEL cleared: buttons, motor pins) are not
 * sampled and print -1 (1.1.2: also pins used as outputs).
 * ------------------------------------------------------------------------- */
#define SYSTEM_IO_ADC_CHANNELS 28

static void system_print_hex32(uint32_t v)
{
  int8_t i;
  for (i = 28; i >= 0; i -= 4) {
    uint8_t d = (uint8_t)((v >> i) & 0x0Fu);
    serial_write((uint8_t)((d < 10u) ? ('0' + d) : ('A' + d - 10u)));
  }
}

static void system_print_port(char name, uint32_t ansel, uint32_t tris, uint32_t port)
{
  printPgmString("[IO:"); serial_write((uint8_t)name);
  printPgmString(",ANSEL="); system_print_hex32(ansel);
  printPgmString(",TRIS="); system_print_hex32(tris);
  printPgmString(",PORT="); system_print_hex32(port);
  printPgmString("]\r\n");
}

/* Pin of each analog input ANx on the PIC32MX470F512L (from the device pack,
 * edc/PIC32MX470F512L.PIC): AN0..15 = RB0..15, AN16..19 = RG6..9, AN20 = RE2,
 * AN21 = RE4, AN22..23 = RE5..6, AN24..26 = RD1..3, AN27 = RE7. */
static volatile uint32_t * const system_adc_ansel[SYSTEM_IO_ADC_CHANNELS] = {
  &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB,
  &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB, &ANSELB,
  &ANSELG, &ANSELG, &ANSELG, &ANSELG,
  &ANSELE, &ANSELE, &ANSELE, &ANSELE, &ANSELD, &ANSELD, &ANSELD, &ANSELE };
static volatile uint32_t * const system_adc_tris[SYSTEM_IO_ADC_CHANNELS] = {
  &TRISB, &TRISB, &TRISB, &TRISB, &TRISB, &TRISB, &TRISB, &TRISB,
  &TRISB, &TRISB, &TRISB, &TRISB, &TRISB, &TRISB, &TRISB, &TRISB,
  &TRISG, &TRISG, &TRISG, &TRISG,
  &TRISE, &TRISE, &TRISE, &TRISE, &TRISD, &TRISD, &TRISD, &TRISE };
static const uint8_t system_adc_bit[SYSTEM_IO_ADC_CHANNELS] = {
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  6, 7, 8, 9,
  2, 4, 5, 6, 1, 2, 3, 7 };

/* Not sampled (1.1.2): pins the firmware uses as digital (ANSEL cleared:
 * buttons, encoders, LED) or as output (motor drivers, LEDs). */
static bool system_adc_channel_digital(uint8_t ch)
{
  uint32_t m = 1u << system_adc_bit[ch];
  return ((*system_adc_ansel[ch] & m) == 0u) || ((*system_adc_tris[ch] & m) == 0u);
}

static int32_t system_adc_read(uint8_t ch)
{
  uint32_t guard = 0;
  AD1CHS = ((uint32_t)ch << 16);      /* CH0SA = ch, negative input VREFL */
  AD1CON1CLR = _AD1CON1_DONE_MASK;
  AD1CON1SET = _AD1CON1_SAMP_MASK;    /* sample; auto-convert after SAMC */
  while ((AD1CON1 & _AD1CON1_DONE_MASK) == 0u) {
    if (++guard > 200000u) { return -2; }  /* never hang the main loop */
  }
  return (int32_t)(ADC1BUF0 & 0x3FFu);
}

/* Two conversions, the second one counts (1.1.2): the first charges the
 * sample capacitor away from the previous channel, so a high-impedance
 * source does not show the value of its neighbour. */
static int32_t system_adc_read2(uint8_t ch)
{
  int32_t v = system_adc_read(ch);
  return (v < 0) ? v : system_adc_read(ch);
}

static void system_report_io(void)
{
  uint8_t ch;
  volatile uint32_t settle;

  system_print_port('A', ANSELA, TRISA, PORTA);
  system_print_port('B', ANSELB, TRISB, PORTB);
  system_print_port('C', ANSELC, TRISC, PORTC);
  system_print_port('D', ANSELD, TRISD, PORTD);
  system_print_port('E', ANSELE, TRISE, PORTE);
  system_print_port('F', ANSELF, TRISF, PORTF);
  system_print_port('G', ANSELG, TRISG, PORTG);

  /* The ADC module is disabled at start-up (CLK_Initialize: PMD1 = 0x1101,
   * bit 0 = AD1MD); its registers ignore writes until it is enabled. Enable
   * it for this reading only (PMD is not locked: PMDLOCK is never set). */
  PMD1CLR = _PMD1_AD1MD_MASK;
  for (settle = 0; settle < 200u; settle++) { }
  AD1CON1 = 0;                                     /* off while configuring */
  AD1CON2 = 0;                                     /* AVDD/AVSS, no scan, 1 result */
  AD1CON3 = _AD1CON3_ADRC_MASK | (31u << _AD1CON3_SAMC_POSITION); /* internal RC clock, 31 TAD sampling (max) */
  AD1CON1 = (7u << _AD1CON1_SSRC_POSITION);        /* auto-convert, integer result */
  AD1CON1SET = _AD1CON1_ON_MASK;
  for (settle = 0; settle < 2000u; settle++) { }   /* ADC warm-up */

  printPgmString("[AD:");
  for (ch = 0; ch < SYSTEM_IO_ADC_CHANNELS; ch++) {
    if (ch) { serial_write(','); }
    printInteger(system_adc_channel_digital(ch) ? -1L : (long)system_adc_read2(ch));
  }
  printPgmString("]\r\n");

  AD1CON1 = 0;                                     /* ADC off again (reset state) */
  PMD1SET = _PMD1_AD1MD_MASK;                      /* and the module disabled, as at start-up */
}

/* ---------------------------------------------------------------------------
 * Carriage light and colour sensor (1.2.0).
 * Pins from Vitro-Media-Lab/Cricut-Maker-Servo (MIT, hal/pic32mx470), found on
 * a Maker 1 and matching the reverse-engineered CutcutGo schematic:
 *   light   RF2: pulled low = on (gate of a P-MOSFET with a pull-up to 3.3 V),
 *           released (input) = off. Never driven high.
 *   sensor  ISL29125 RGB light sensor, I2C address 0x44, on RA2 = SCL and
 *           RA3 = SDA (ribbon cable to the carriage). Bit-banged open drain:
 *           the latch stays 0, a line is pulled low by making it an output
 *           and released by making it an input. About 100 kHz, polled, no
 *           interrupts, main loop only.
 * ------------------------------------------------------------------------- */
#define SN_SCL         (1u << 2)       /* RA2 */
#define SN_SDA         (1u << 3)       /* RA3 */
#define SN_LIGHT       (1u << 2)       /* RF2 */
#define SN_ADDR        0x44u
#define SN_REG_ID      0x00u
#define SN_REG_CONFIG1 0x01u
#define SN_REG_GREEN_L 0x09u
#define SN_ID          0x7Du
#define SN_HALF_BIT    480u            /* CP0 count ticks (SYSCLK/2 = 48 MHz): 10 us = 50 kHz (1.3.0, as
                                          Vitro's core/i2c.c: slow enough for the long ribbon cable) */

static uint8_t sn_ready;               /* sensor configured since start-up */
static uint8_t sn_range = 1;           /* 0 = 375 lux, 1 = 10000 lux full scale. 1.3.0: default 1;
                                          with the light on the sensor reads above 20000 in this
                                          range (Vitro), so 375 lux would saturate */

static void sn_delay(void)
{
  uint32_t c0 = _CP0_GET_COUNT();
  while ((_CP0_GET_COUNT() - c0) < SN_HALF_BIT) { }
}

static void sn_scl(bool released) { if (released) { TRISASET = SN_SCL; } else { TRISACLR = SN_SCL; } }
static void sn_sda(bool released) { if (released) { TRISASET = SN_SDA; } else { TRISACLR = SN_SDA; } }

/* Release SCL and wait for it to go high (the slave may stretch the clock). */
static bool sn_scl_high(void)
{
  uint32_t c0 = _CP0_GET_COUNT();
  sn_scl(true);
  while ((PORTA & SN_SCL) == 0u) {
    if ((_CP0_GET_COUNT() - c0) > 48000u) { return false; }   /* 1 ms */
  }
  return true;
}

static void sn_bus_init(void)
{
  LATACLR = SN_SCL | SN_SDA;           /* low when driven, never high */
  CNPUASET = SN_SCL | SN_SDA;          /* weak pull-ups in addition to the board's */
  sn_scl(true);
  sn_sda(true);
}

static bool sn_start(void)
{
  uint8_t i;
  sn_sda(true);
  if (!sn_scl_high()) { return false; }
  sn_delay();
  /* A slave holding SDA low after an interrupted transfer: clock it free. */
  for (i = 0; (i < 9u) && ((PORTA & SN_SDA) == 0u); i++) {
    sn_scl(false); sn_delay();
    if (!sn_scl_high()) { return false; }
    sn_delay();
  }
  if ((PORTA & SN_SDA) == 0u) { return false; }
  sn_sda(false); sn_delay();
  sn_scl(false); sn_delay();
  return true;
}

static void sn_stop(void)
{
  sn_sda(false); sn_delay();
  (void)sn_scl_high(); sn_delay();
  sn_sda(true); sn_delay();
}

static bool sn_write_byte(uint8_t b)
{
  uint8_t i;
  bool ack;
  for (i = 0; i < 8u; i++) {
    sn_sda((b & 0x80u) != 0u); b <<= 1;
    sn_delay();
    if (!sn_scl_high()) { return false; }
    sn_delay();
    sn_scl(false);
  }
  sn_sda(true); sn_delay();
  if (!sn_scl_high()) { return false; }
  sn_delay();
  ack = ((PORTA & SN_SDA) == 0u);
  sn_scl(false); sn_delay();
  return ack;
}

static uint8_t sn_read_byte(bool ack)
{
  uint8_t i, b = 0;
  sn_sda(true);
  for (i = 0; i < 8u; i++) {
    sn_delay();
    (void)sn_scl_high();
    sn_delay();
    b = (uint8_t)((b << 1) | (((PORTA & SN_SDA) != 0u) ? 1u : 0u));
    sn_scl(false);
  }
  sn_sda(!ack); sn_delay();
  (void)sn_scl_high(); sn_delay();
  sn_scl(false);
  sn_sda(true); sn_delay();
  return b;
}

static bool sn_reg_write(uint8_t reg, uint8_t val)
{
  bool ok = sn_start() && sn_write_byte((uint8_t)(SN_ADDR << 1)) && sn_write_byte(reg) && sn_write_byte(val);
  sn_stop();
  return ok;
}

static bool sn_reg_read(uint8_t reg, uint8_t *val)
{
  bool ok = sn_start() && sn_write_byte((uint8_t)(SN_ADDR << 1)) && sn_write_byte(reg)
            && sn_start() && sn_write_byte((uint8_t)((SN_ADDR << 1) | 1u));
  if (ok) { *val = sn_read_byte(false); }
  sn_stop();
  return ok;
}

static void sn_print_hex8(uint8_t v);

/* 1.3.0: n bytes from reg on in one transaction (the sensor increments the register address),
 * as Vitro-Media-Lab/Cricut-Maker-Servo core/i2c.c i2c_read_reg() (MIT, Elijah Davis): green,
 * red and blue come from the same conversion instead of 12 separate reads. */
static bool sn_reg_read_n(uint8_t reg, uint8_t *buf, uint8_t n)
{
  uint8_t i;
  bool ok = sn_start() && sn_write_byte((uint8_t)(SN_ADDR << 1)) && sn_write_byte(reg)
            && sn_start() && sn_write_byte((uint8_t)((SN_ADDR << 1) | 1u));
  for (i = 0; ok && (i < n); i++) { buf[i] = sn_read_byte(i < (uint8_t)(n - 1u)); }
  sn_stop();
  return ok;
}

/* 1.3.0: does a device answer at this 7-bit address? (address byte only, then stop) */
static bool sn_probe(uint8_t addr)
{
  bool ok = sn_start() && sn_write_byte((uint8_t)(addr << 1));
  sn_stop();
  return ok;
}

/* $I2C (1.3.0): the bus lines at rest and every address that answers, as Vitro's $I2C:
 * [I2C:SCL=1,SDA=1,found=44] (hex). Read only: an address byte, no data written. */
static void system_report_i2c(void)
{
  uint8_t a, n = 0;
  uint32_t p;
  sn_bus_init();
  sn_delay();
  p = PORTA;
  printPgmString("[I2C:SCL="); serial_write(((p & SN_SCL) != 0u) ? '1' : '0');
  printPgmString(",SDA="); serial_write(((p & SN_SDA) != 0u) ? '1' : '0');
  printPgmString(",found=");
  for (a = 0x08u; a < 0x78u; a++) {
    if (sn_probe(a)) {
      if (n++ > 0u) { serial_write(' '); }
      sn_print_hex8(a);
    }
  }
  if (n == 0u) { printPgmString("none"); }
  printPgmString("]\r\n");
}

static void sn_print_hex8(uint8_t v)
{
  uint8_t d = (uint8_t)(v >> 4);
  serial_write((uint8_t)((d < 10u) ? ('0' + d) : ('A' + d - 10u)));
  d = (uint8_t)(v & 0x0Fu);
  serial_write((uint8_t)((d < 10u) ? ('0' + d) : ('A' + d - 10u)));
}

static bool system_light_on(void) { return (TRISF & SN_LIGHT) == 0u; }

static void system_light(bool on)
{
  LATFCLR = SN_LIGHT;                  /* only ever pulled low */
  if (on) { TRISFCLR = SN_LIGHT; } else { TRISFSET = SN_LIGHT; }
}

/* $SN: [SN:<red>,<green>,<blue>,<light 0|1>,<range 0|1>] (16-bit counts), or
 * [SN:ERR=nak] (no answer on the bus) / [SN:ERR=id:<hex>] (another chip). */
static void system_report_sensor(void)
{
  uint8_t id, d[6];
  uint16_t r, g, b;
  if (!sn_ready) {
    sn_bus_init();
    if (!sn_reg_read(SN_REG_ID, &id)) { printPgmString("[SN:ERR=nak]\r\n"); return; }
    if (id != SN_ID) { printPgmString("[SN:ERR=id:"); sn_print_hex8(id); printPgmString("]\r\n"); return; }
    /* CONFIG1: mode 101 = red, green, blue continuously; 16 bit; range. */
    if (!sn_reg_write(SN_REG_CONFIG1, (uint8_t)(0x05u | (sn_range ? 0x08u : 0u)))) { printPgmString("[SN:ERR=nak]\r\n"); return; }
    sn_ready = 1;
  }
  if (!sn_reg_read_n(SN_REG_GREEN_L, d, 6u)) {
    sn_ready = 0;
    printPgmString("[SN:ERR=nak]\r\n");
    return;
  }
  g = (uint16_t)(((uint16_t)d[1] << 8) | d[0]);   /* 09/0A green, 0B/0C red, 0D/0E blue */
  r = (uint16_t)(((uint16_t)d[3] << 8) | d[2]);
  b = (uint16_t)(((uint16_t)d[5] << 8) | d[4]);
  printPgmString("[SN:"); print_uint32_base10(r);
  serial_write(','); print_uint32_base10(g);
  serial_write(','); print_uint32_base10(b);
  serial_write(','); serial_write(system_light_on() ? '1' : '0');
  serial_write(','); serial_write(sn_range ? '1' : '0');
  printPgmString("]\r\n");
}

/* Live encoder position (1.3.0). The encoders count 8 per GRBL step; a positive GRBL move is
 * a negative change of rel_pos (the servo drives -rel_pos towards +counts, see hal_servo_tick).
 * rel_pos is an aligned 32-bit word written by the encoder interrupt: one read is atomic. */
static int enc_rel0_x, enc_rel0_y;
static float enc_pos0_x, enc_pos0_y;

void system_enc_sync(const float *position)
{
  enc_rel0_x = HAL_MOTOR_X.rel_pos;
  enc_rel0_y = HAL_MOTOR_Y.rel_pos;
  enc_pos0_x = position[X_AXIS];
  enc_pos0_y = position[Y_AXIS];
}

void system_enc_position(float *x, float *y)
{
  int rx = HAL_MOTOR_X.rel_pos, ry = HAL_MOTOR_Y.rel_pos;
  *x = enc_pos0_x - (float)(rx - enc_rel0_x) / HAL_X_COUNTS_PER_MM;
  *y = enc_pos0_y - (float)(ry - enc_rel0_y) / HAL_Y_COUNTS_PER_MM;
}

/* Buttons held down now (1.3.0). Load and power are active low (as hal/button.c reads them);
 * pause and logo are read as active high, as in hal/button.c and Vitro's hal_buttons(), which
 * both leave their polarity unconfirmed: if |Pn:H or S shows without a press, it is the other way. */
uint8_t system_buttons(void)
{
  uint32_t pb = PORTB, pd = PORTD, pf = PORTF;
  uint8_t b = 0;
  if ((pb & (1u << (BTN_PAUSE & 0x0F))) != 0u) { b |= 1u; }
  if ((pb & (1u << (BTN_LOGO & 0x0F))) != 0u) { b |= 2u; }
  if ((pd & (1u << (BTN_UPDOWN & 0x0F))) == 0u) { b |= 4u; }
  if ((pf & (1u << (BTN_POWER & 0x0F))) == 0u) { b |= 8u; }
  return b;
}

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
        case 'S' : // Puts Grbl to sleep [IDLE/ALARM]; $SN colour sensor (1.2.0)
          if (line[2] == 'N') { // $SN read, $SN=0|1 set range 375 / 10000 lux and read
            if (line[3] == '=') {
              if (((line[4] != '0') && (line[4] != '1')) || (line[5] != 0)) { return(STATUS_INVALID_STATEMENT); }
              sn_range = (uint8_t)(line[4] - '0');
              sn_ready = 0;                /* configure again with the new range */
            } else if (line[3] != 0) { return(STATUS_INVALID_STATEMENT); }
            system_report_sensor();
            break;
          }
          if ((line[2] != 'L') || (line[3] != 'P') || (line[4] != 0)) { return(STATUS_INVALID_STATEMENT); }
          system_set_exec_state_flag(EXEC_SLEEP); // Set to execute sleep mode immediately
          break;
        case 'P' : // Diagnostics: $POS (encoder position versus commanded position)
          {
            if ((line[2] == 'O') && (line[3] == 'S') && (line[4] == 0)) { // $POS: encoder position versus commanded position
              printPgmString("[POS:X rel="); printInteger((long)HAL_MOTOR_X.rel_pos);
              printPgmString(" th="); printInteger((long)HAL_MOTOR_X.rel_pos_th);
              printPgmString(" Y rel="); printInteger((long)HAL_MOTOR_Y.rel_pos);
              printPgmString(" th="); printInteger((long)HAL_MOTOR_Y.rel_pos_th);
              printPgmString(" Xerr="); printInteger((long)HAL_MOTOR_X.error_total);
              printPgmString(" Yerr="); printInteger((long)HAL_MOTOR_Y.error_total);
              printPgmString("]\r\n");
              break;
            }
            return(STATUS_INVALID_STATEMENT);
          }
          break;
        case 'V' : // Servo drive: $VG (show settings), $VF=speed factor, $VM=0|1|2 (burst/servo/servo with Vitro PID), $VK (Vitro PID gains), $VA (speed/accel limits), $VP=d0x,kffx,kpx,kix,d0y,kffy,kpy,kiy, $VS=dx,dy,v_mm_s,acc_mm_s2 (test move with trace), $VT=1|0 (job following-error log)
          {
            float v[8];
            int k;
            if ((line[2] == 'G') && (line[3] == 0)) { /* $VG: current servo settings */
              const hal_servo_params_t *gp[2] = { &HAL_SERVO_X, &HAL_SERVO_Y };
              printPgmString("[VG:");
              for (k = 0; k < 2; k++) {
                printFloat(gp[k]->d0, 3); printPgmString(","); printFloat(gp[k]->kff, 3); printPgmString(",");
                printFloat(gp[k]->kp, 3); printPgmString(","); printFloat(gp[k]->ki, 3); printPgmString(",");
              }
              printPgmString("VF="); printFloat(hal_servo_vscale, 2);
              printPgmString(",VM="); printInteger((long)hal_servo_job_enabled);
              printPgmString("]\r\n");
              break;
            }
            if ((line[2] == 'A') && ((line[3] == 0) || (line[3] == '='))) {
              /* $VA (1.5.0): servo limits vx,vy (mm/s), ax,ay (mm/s^2), umax (% drive); $VA=<5 values>
               * sets them until power-off. Ranges vx 5..250, vy 5..150, ax/ay 50..3000, umax 20..80. */
              float av[5];
              if (line[3] == '=') {
                if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); }
                char_counter = 4;
                for (k = 0; k < 5; k++) {
                  if (!read_float(line, &char_counter, &av[k])) { return(STATUS_BAD_NUMBER_FORMAT); }
                  if (line[char_counter] == ',') { char_counter++; }
                }
                if (line[char_counter] != 0) { return(STATUS_INVALID_STATEMENT); }
                if (av[0] < 5.0f || av[0] > 250.0f || av[1] < 5.0f || av[1] > 150.0f ||
                    av[2] < 50.0f || av[2] > 3000.0f || av[3] < 50.0f || av[3] > 3000.0f ||
                    av[4] < 20.0f || av[4] > 80.0f) { return(STATUS_INVALID_STATEMENT); }
                hal_servo_lim.vx = av[0]; hal_servo_lim.vy = av[1];
                hal_servo_lim.ax = av[2]; hal_servo_lim.ay = av[3]; hal_servo_lim.umax = av[4];
              }
              printPgmString("[VA:"); printFloat(hal_servo_lim.vx, 1); serial_write(',');
              printFloat(hal_servo_lim.vy, 1); serial_write(','); printFloat(hal_servo_lim.ax, 0); serial_write(',');
              printFloat(hal_servo_lim.ay, 0); serial_write(','); printFloat(hal_servo_lim.umax, 1);
              printPgmString("]\r\n");
              break;
            }
            if ((line[2] == 'K') && ((line[3] == 0) || (line[3] == '='))) {
              /* $VK (1.4.0): gains of the Vitro PID ($VM=2), X then Y, each kp,ki,kd,kff,kaff,kfc,imax,db
               * (units as vitro-servo $150..$230). $VK=<16 values> sets them until power-off. */
              hal_servo_pid_t *pp[2] = { &HAL_PID_X, &HAL_PID_Y };
              float kv[16];
              if (line[3] == '=') {
                if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); }
                char_counter = 4;
                for (k = 0; k < 16; k++) {
                  if (!read_float(line, &char_counter, &kv[k])) { return(STATUS_BAD_NUMBER_FORMAT); }
                  if (kv[k] < 0.0f || kv[k] > 1000.0f) { return(STATUS_INVALID_STATEMENT); }
                  if (line[char_counter] == ',') { char_counter++; }
                }
                if (line[char_counter] != 0) { return(STATUS_INVALID_STATEMENT); }
                for (k = 0; k < 2; k++) {
                  pp[k]->kp = kv[8*k+0]; pp[k]->ki = kv[8*k+1]; pp[k]->kd = kv[8*k+2]; pp[k]->kff = kv[8*k+3];
                  pp[k]->kaff = kv[8*k+4]; pp[k]->kfc = kv[8*k+5]; pp[k]->imax = kv[8*k+6]; pp[k]->db = kv[8*k+7];
                }
              }
              printPgmString("[VK:");
              for (k = 0; k < 2; k++) {
                printFloat(pp[k]->kp, 3); serial_write(','); printFloat(pp[k]->ki, 3); serial_write(',');
                printFloat(pp[k]->kd, 3); serial_write(','); printFloat(pp[k]->kff, 3); serial_write(',');
                printFloat(pp[k]->kaff, 3); serial_write(','); printFloat(pp[k]->kfc, 3); serial_write(',');
                printFloat(pp[k]->imax, 3); serial_write(','); printFloat(pp[k]->db, 3);
                printPgmString((k == 0) ? "," : "]\r\n");
              }
              break;
            }
            if ((line[2] != 'P' && line[2] != 'S' && line[2] != 'M' && line[2] != 'T' && line[2] != 'F') || (line[3] != '=')) { return(STATUS_INVALID_STATEMENT); }
            if (line[2] == 'F') { /* $VF=factor: job speed factor (0.5..8, 1.5.0; was ..2) on the programmed feed rate (F1500 = 25 mm/s) */
              float fv;
              char_counter = 4;
              if (!read_float(line, &char_counter, &fv)) { return(STATUS_BAD_NUMBER_FORMAT); }
              if (fv < 0.5f || fv > 8.0f) { return(STATUS_INVALID_STATEMENT); }
              hal_servo_vscale = fv;
              printPgmString("[VF:"); printFloat(fv, 2); printPgmString("]\r\n");
              break;
            }
            if (line[2] == 'T') { /* $VT=1 start job log, $VT=0 stop and print it */
              if (line[4] == '0') {
                int n = hal_servo_log_count(), w;
                const int16_t *lg;
                hal_servo_joblog(0);
                printPgmString("[VT:n="); printInteger((long)n); printPgmString(" window=50ms]\r\n");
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
            if (line[2] == 'M') { /* $VM=0|1|2: old burst drive (0), servo with our controller (1), servo with the Vitro PID (2, 1.4.0) */
              if (((line[4] < '0') || (line[4] > '2')) || (line[5] != 0)) { return(STATUS_INVALID_STATEMENT); }
              if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); }
              hal_servo_job_enabled = line[4] - '0';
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
        case 'L' : // Carriage light (1.2.0): $LIGHT report, $LIGHT=1 on, $LIGHT=0 off; $LOAD (1.3.0)
          if ((line[2] == 'O') && (line[3] == 'A') && (line[4] == 'D') && (line[5] == 0)) {
            /* $LOAD: share of the 1 ms Timer1 tick (servo, timers, LEDs) in per mille, last and
             * highest since the previous $LOAD. Idea from Vitro's $D [LOAD:...] (MIT). */
            uint32_t last, peak;
            timer_take_load(&last, &peak);
            printPgmString("[LOAD:tick="); print_uint32_base10(last / 48u);
            printPgmString(",peak="); print_uint32_base10(peak / 48u);
            printPgmString("]\r\n");
            break;
          }
          if ((line[2] != 'I') || (line[3] != 'G') || (line[4] != 'H') || (line[5] != 'T')) { return(STATUS_INVALID_STATEMENT); }
          if (line[6] == '=') {
            if (((line[7] != '0') && (line[7] != '1')) || (line[8] != 0)) { return(STATUS_INVALID_STATEMENT); }
            system_light(line[7] == '1');
          } else if (line[6] != 0) { return(STATUS_INVALID_STATEMENT); }
          printPgmString("[LIGHT:"); serial_write(system_light_on() ? '1' : '0'); printPgmString("]\r\n");
          break;
        case 'M' : // Mat (1.1.0): $MAT report, $MAT=<mm> load by mm (also the button's distance from then on), $MAT=0 unload [IDLE/ALARM]
          {
            float mm;
            if ((line[2] != 'A') || (line[3] != 'T')) { return(STATUS_INVALID_STATEMENT); }
            if (line[4] == '=') {
              char_counter = 5;
              if (!read_float(line, &char_counter, &mm) || (line[char_counter] != 0)) { return(STATUS_BAD_NUMBER_FORMAT); }
              if ((mm < 0.0f) || (mm > MAT_LOAD_MAX_MM)) { return(STATUS_INVALID_STATEMENT); }
              if (sys.state != STATE_IDLE) { return(STATUS_IDLE_ERROR); }
              if (mm > 0.0f) {
                sys.mat_load_mm = mm;
                if (!sys.mat_loaded) { system_set_exec_state_flag(EXEC_MAT_LOAD_UNLOAD); }
              } else if (sys.mat_loaded) {
                system_set_exec_state_flag(EXEC_MAT_LOAD_UNLOAD);
              }
            } else if (line[4] != 0) { return(STATUS_INVALID_STATEMENT); }
            /* State before the requested move: loaded, feed, load distance. */
            printPgmString("[MAT:"); print_uint8_base10(sys.mat_loaded);
            serial_write(','); printFloat(sys.mat_feed_mm, 1);
            serial_write(','); printFloat((sys.mat_load_mm > 0.0f) ? sys.mat_load_mm : MAT_LOAD_DEFAULT_MM, 1);
            printPgmString("]\r\n");
          }
          break;
        case 'I' : // Print or store build info. [IDLE/ALARM]
          if ((line[2] == 'O') && (line[3] == 0)) { // $IO (1.1.0): port and analog input diagnostics
            system_report_io();
            break;
          }
          if ((line[2] == '2') && (line[3] == 'C') && (line[4] == 0)) { // $I2C (1.3.0): scan the sensor bus
            system_report_i2c();
            break;
          }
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
