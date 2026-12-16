#include "gravure.h"
#include "gravure_profile.h"

#ifndef RT_APPLICATION_USE_SIM
#error "Gravure example is only for simulation"
#endif

/* The caller owns the cycle. A queued action is applied at the next tick. */
static struct {
    int speed, target, recipe, fault, phase, revision, action, value;
    int offset[PRESS_UNITS];
} line;

void gravure_init(void) {
    line.speed = line.target = line.fault = line.phase = line.action = line.revision = 0;
    line.recipe = PRESS_RECIPE;
    for (int i = 0; i < PRESS_UNITS; ++i) line.offset[i] = 0;
}

static int active(int unit) {
    return unit > 0 && unit <= PRESS_UNITS && (line.recipe & (1 << (unit - 1))) != 0;
}

int gravure_request(int action, int value) {
    if (line.action != 0) return 0;
    switch (action) {
        case G_START:
            if (line.fault || line.speed || line.target) return 0;
            break;
        case G_STOP: break;
        case G_RECIPE:
            if (line.speed || line.target || line.fault || value < 1 || value >= (1 << PRESS_UNITS)) return 0;
            break;
        case G_FAULT:
            if (!active(value) || line.fault) return 0;
            break;
        case G_CLEAR:
            if (line.speed || !line.fault) return 0;
            break;
        case G_TRIM:
            if (line.fault || !active(value) || (line.recipe & ((1 << (value - 1)) - 1)) == 0) return 0;
            break;
        default: return 0;
    }
    line.action = action;
    line.value = value;
    return 1;
}

void gravure_cycle(void) {
    switch (line.action) {
        case G_START: line.target = 120; break;
        case G_STOP: line.target = 0; break;
        case G_RECIPE: line.recipe = line.value; break;
        case G_FAULT: line.fault = line.value; line.target = 0; break;
        case G_CLEAR: line.fault = 0; break;
        case G_TRIM: line.offset[line.value - 1] = (line.phase + line.value * 7) % 41 - 20; break;
        default: break;
    }
    if (line.action) {
        line.revision = (line.revision + 1) % 1000000000;
        line.action = 0;
    }
    if (line.speed < line.target) line.speed += 10;
    else if (line.speed > line.target) line.speed -= 10;
    if (line.speed) line.phase = (line.phase + 1) % 41;
}

int gravure_speed(void) { return line.speed; }
int gravure_recipe(void) { return line.recipe; }
int gravure_fault(void) { return line.fault; }
int gravure_revision(void) { return line.revision; }
const char *gravure_profile(void) { return PRESS_PROFILE; }

/* Simulated longitudinal deviation in micrometres, followers only. */
int gravure_deviation(int unit) {
    if (!active(unit)) return 0;
    return (line.phase + unit * 7) % 41 - 20 - line.offset[unit - 1];
}
