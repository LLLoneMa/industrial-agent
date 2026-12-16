#ifndef GRAVURE_H
#define GRAVURE_H

/* Simulation only. No PDO, OD, hardware or blocking calls. */
enum gravure_action { G_START = 1, G_STOP, G_RECIPE, G_FAULT, G_CLEAR, G_TRIM };
void gravure_init(void);
void gravure_cycle(void);
int gravure_request(int action, int value);
int gravure_speed(void);
int gravure_recipe(void);
int gravure_fault(void);
int gravure_deviation(int unit);
int gravure_revision(void);
const char *gravure_profile(void);

#endif
