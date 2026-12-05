/*
 * pocket_opl.c - tiny WebAssembly wrapper around Nuked-OPL3 for Wolf3D Scriptable Port.
 * Copyright (C) 2026 Wolf3D Scriptable Port contributors.
 * SPDX-License-Identifier: LGPL-2.1-or-later
 *
 * Exports: pocket_reset(rate), pocket_reg(reg, value), pocket_render(n),
 * pocket_buffer() -> pointer to an int16[4096] mono scratch buffer.
 */
#include <stddef.h>
#include <stdint.h>
#include "opl3.h"

void *memset(void *d, int c, size_t n) { unsigned char *p = d; while (n--) *p++ = (unsigned char)c; return d; }
void *memcpy(void *d, const void *s, size_t n) { unsigned char *p = d; const unsigned char *q = s; while (n--) *p++ = *q++; return d; }

static opl3_chip chip;
static int16_t mono[4096];
static int16_t frame[2];

__attribute__((export_name("pocket_buffer"))) int16_t *pocket_buffer(void) { return mono; }

__attribute__((export_name("pocket_reset"))) void pocket_reset(uint32_t rate) {
    OPL3_Reset(&chip, rate);
    OPL3_WriteReg(&chip, 0x01, 0x20); /* OPL2 wave-select enable, as used by IMF data */
}

__attribute__((export_name("pocket_reg"))) void pocket_reg(uint32_t reg, uint32_t value) {
    OPL3_WriteReg(&chip, (uint16_t)(reg & 0xff), (uint8_t)value);
}

__attribute__((export_name("pocket_render"))) void pocket_render(uint32_t n) {
    if (n > 4096) n = 4096;
    for (uint32_t i = 0; i < n; i++) {
        OPL3_GenerateResampled(&chip, frame);
        mono[i] = (int16_t)(((int32_t)frame[0] + frame[1]) / 2); /* downmix to mono */
    }
}
