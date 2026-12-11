#pragma once
// The rear exhaust backfire's trigger, ported from the web build
// (src/game/engine.ts: BACKFIRE_LIFT_RATE, BACKFIRE_LOCKOUT, the upshift rule
// and the gear ladder). The rule lives here, free of any engine object, so it
// is the same rule the web and Unity builds run. The flame itself is spawned
// by AGRNVehiclePawn::FireBackfire from a particle system the designer sets.

#include "CoreMinimal.h"

namespace GRNBackfire
{
	/** Throttle drop per second that counts as a lift (engine.ts). */
	constexpr float LiftRate = 6.f;
	/** One lift, one bang (seconds). */
	constexpr float Lockout = 0.25f;
	/** m/s: below this the pipe does not light. */
	constexpr float MinSpeed = 14.f;
	/** Throttle held through an upshift for the pipe to light. */
	constexpr float ShiftThrottle = 0.6f;

	/** Upshift points on the rev counter, km/h (the same ladder as Unity's
	 *  GameController and the web HUD). Index is the gear minus one. */
	constexpr float GearKmh[] = { 0.f, 55.f, 95.f, 145.f, 200.f, 260.f, 320.f };

	/** The gear a car is in at this speed, counting from 0. */
	inline int32 GearFor(float SpeedKmh)
	{
		int32 Gear = 0;
		const int32 Count = UE_ARRAY_COUNT(GearKmh);
		while (Gear < Count - 2 && SpeedKmh >= GearKmh[Gear + 1]) Gear++;
		return Gear;
	}

	/** The lift and upshift trigger. Holds the last throttle and the lockout,
	 *  and returns true on the step a flame should leave the pipes. */
	struct FTrigger
	{
		float LastThrottle = 0.f;
		float LockoutLeft = 0.f;

		bool Tick(float Throttle, float SpeedMs, float Dt, bool bUpshift)
		{
			if (Dt <= 0.f) return false;
			const float LiftRateNow = FMath::Max(0.f, (LastThrottle - Throttle) / Dt);
			LastThrottle = Throttle;
			LockoutLeft -= Dt;

			const bool bLift = LiftRateNow > LiftRate && LockoutLeft <= 0.f && SpeedMs > MinSpeed;
			// An upshift cuts fuel with the foot flat and is not under the lockout.
			const bool bShift = bUpshift && Throttle > ShiftThrottle && SpeedMs > MinSpeed;
			if (!bLift && !bShift) return false;
			LockoutLeft = Lockout;
			return true;
		}
	};
}
