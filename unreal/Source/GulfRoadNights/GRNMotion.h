#pragma once

// How a shell moves on its springs, and where its wheels go while it does.
//
// The port had the handling model and none of the motion that goes with
// it: the body was a rigid slab laid on the road, so a car through the
// sweeper at 1.4 g sat as flat as one parked, never dived under the
// brakes, and its four wheels pointed straight ahead at full lock. This
// is src/game/attitude.ts and src/game/suspension.ts carried over
// number for number, in the same engine-free style as GRNSim.h so the
// parity test can build it with a plain g++ and drive it against the
// TypeScript (tests/motion-parity.mjs).
//
// CONVENTIONS. The numbers are the web build's. Roll is positive with the
// RIGHT side down — the same as Unreal's FRotator::Roll — and pitch is
// positive with the NOSE DOWN, which is the opposite of FRotator::Pitch:
// the pawn writes Pitch = -Pitch. Offsets are in the car's frame, X
// forward and Y right, Unreal's, where the web has +z forward and +x to
// the left; the mapping (x_web = -y, z_web = x) is exercised by the
// parity test rather than trusted.

#include <algorithm>
#include <cmath>

namespace GRNMotion
{
	// The body (attitude.ts ATTITUDE).
	constexpr double RollRefAccel = 14.0;
	constexpr double RollOver = 1.1;
	constexpr double PitchPerAccel = 0.0039;
	constexpr double PitchDiveMax = 0.045;
	constexpr double PitchSquatMax = -0.033;
	constexpr double RollPerLongG = 0.1;
	constexpr double PitchPerLatG = 0.12;
	constexpr double StrokeKeep = 0.006;
	constexpr double MaxStep = 0.25;

	// Suspension (handling.ts).
	constexpr double SuspStrokeM = 0.17;
	constexpr double SuspCamberGain = 0.2;
	constexpr double RoadWheelLock = 0.52;

	/** Degrees of lean per g of cornering, by silhouette (mods.ts
	 *  ROLL_DEG_PER_G) — the sedan's, which is what a car the port has
	 *  not been told about gets. */
	constexpr double SedanRollDegPerG = 4.2;
	/** Radians of roll at the acceleration the target saturates at
	 *  (mods.ts rollMaxRad). */
	inline double RollMaxRad(double DegPerG)
	{
		return DegPerG * (RollRefAccel / 9.81) * 3.14159265358979323846 / 180.0;
	}

	/** How one car's body moves (chassis.ts RollSpec). The defaults are the
	 *  street sedan's, which is what a car the port has not been told about
	 *  gets. Radians, metres and seconds. */
	struct FRollSpec
	{
		double PerG = 0.0940427776754885;      // lean per g while the springs are free
		double Max = 0.13788101090755203;        // the most the lean closes on
		double W = 10.30442390377452;            // roll, rad/s, and its damping ratio
		double Zeta = 0.6;
		double PitchW = 10.945308805106839;
		double PitchZeta = 0.72;
		double Centre = 0.13;      // height of the roll axis
		double Sway = 0.007541981901043884;      // sideways give, m per g, and its rate
		double SwayRate = 36.06548366321082;
		double HalfTrack = 0.93;
		double HalfBase = 1.51;
	};

	struct FAttitude
	{
		double Roll = 0.0;      // + right side down
		double Pitch = 0.0;     // + nose down
		double RollVel = 0.0;
		double PitchVel = 0.0;
		double Sway = 0.0;      // sideways give, m along the web's +x (left)
	};

	inline double Clamp(double X, double Lo, double Hi) { return X < Lo ? Lo : X > Hi ? Hi : X; }

	/** The rate the direction of TRAVEL turns, times speed: the road's own
	 *  curvature plus the change in slip angle. Right turns are positive. */
	inline double LateralAccel(double Curvature, double Speed, double BetaRate)
	{
		return (Curvature * Speed + BetaRate) * Speed;
	}

	/** A damped spring over one frame, solved rather than stepped. */
	inline void Spring(double& X, double& V, double Target, double W, double Zeta, double Dt)
	{
		const double Wd = W * std::sqrt(1.0 - Zeta * Zeta);
		const double Decay = std::exp(-Zeta * W * Dt);
		const double C = std::cos(Wd * Dt);
		const double Sn = std::sin(Wd * Dt) / Wd;
		const double X0 = X - Target;
		const double V0 = V;
		X = Target + Decay * (X0 * C + (V0 + Zeta * W * X0) * Sn);
		V = Decay * (V0 * C - (W * W * X0 + Zeta * W * V0) * Sn);
	}

	/** The soft limit: U while there is travel left, closing on 1. */
	inline double SoftLimit(double U)
	{
		const double A = std::fabs(U);
		return U / std::cbrt(1.0 + A * A * A);
	}

	/** One frame of the body. */
	inline void StepAttitude(FAttitude& A, double LatAccel, double LongAccel, const FRollSpec& Spec, double Dt,
		double DiveMax = PitchDiveMax)
	{
		const double Step = std::min(Dt, MaxStep);
		if (!(Step > 0.0)) return;
		const double LatG = LatAccel / 9.81;
		const double LongG = LongAccel / 9.81;
		const double PitchTarget = Clamp(
			-LongAccel * PitchPerAccel * (1.0 + PitchPerLatG * std::min(1.0, std::fabs(LatG))), PitchSquatMax, DiveMax);
		Spring(A.Pitch, A.PitchVel, PitchTarget, Spec.PitchW, Spec.PitchZeta, Step);

		const double Room = SuspStrokeM - StrokeKeep - std::fabs(std::sin(A.Pitch)) * Spec.HalfBase;
		const double Max = std::min(Spec.Max, Room / (Spec.HalfTrack * RollOver));
		const double Want = (-LatG * (1.0 + RollPerLongG * std::min(1.0, std::fabs(LongG))) * Spec.PerG) / Max;
		const double RollTarget = SoftLimit(Want) * Max;
		Spring(A.Roll, A.RollVel, RollTarget, Spec.W, Spec.Zeta, Step);
		const double Stop = Max * RollOver;
		if (std::fabs(A.Roll) > Stop)
		{
			A.Roll = A.Roll > 0.0 ? Stop : -Stop;
			if (A.RollVel * A.Roll > 0.0) A.RollVel = 0.0;
		}
		A.Sway += ((-RollTarget / Spec.PerG) * Spec.Sway - A.Sway) * (1.0 - std::exp(-Spec.SwayRate * Step));
	}

	/** The same for a car the port only knows the lean of: RollMax is that
	 *  car's radians at RollRefAccel (RollMaxRad), on the sedan's springs. */
	inline void StepAttitude(FAttitude& A, double LatAccel, double LongAccel, double RollMax, double Dt)
	{
		FRollSpec Spec;
		const double K = RollMax / RollMaxRad(SedanRollDegPerG);
		Spec.PerG *= K;
		Spec.Max *= K;
		StepAttitude(A, LatAccel, LongAccel, Spec, Dt);
	}

	/** How far the shell stands off the car's centreline, metres along the
	 *  web's +x (left): turning about its own roll axis, plus the give. */
	inline double ShellShift(const FAttitude& A, const FRollSpec& Spec)
	{
		return Spec.Centre * std::sin(A.Roll) + A.Sway;
	}

	/**
	 * Where a hub must sit, in the body's frame, for its contact patch to
	 * stay on a flat road. X is forward, Y to the right, Roll right-down,
	 * Pitch nose-down. The yaw is outside both and does not change a
	 * point's height, so the height row of the roll-then-pitch matrix is
	 * all this needs, solved for the hub's own height:
	 *
	 *     worldZ = x sin(pitchDown) + cos(pitchDown) (z cos(roll) - y sin(roll))
	 *
	 * which reduces to RestZ when the car is level.
	 */
	inline double HubHeight(double RestZ, double X, double Y, double Roll, double PitchDown)
	{
		const double Cr = std::cos(Roll);
		const double Cp = std::cos(PitchDown);
		const double Denom = Cr * Cp;
		if (std::fabs(Denom) < 1e-6) return RestZ;
		return (RestZ + Cp * std::sin(Roll) * Y + std::sin(PitchDown) * X) / Denom;
	}

	struct FWheelSolve
	{
		double Z = 0.0;        // hub height in the body's frame
		double Camber = 0.0;   // lean to give the wheel, + right side down
		double Travel = 0.0;   // + is the hub rising in the body
		bool bLifted = false;
	};

	inline FWheelSolve SolveWheel(double RestZ, double X, double Y, double Roll, double PitchDown,
		double Stroke = SuspStrokeM, double CamberGain = SuspCamberGain)
	{
		const double Want = HubHeight(RestZ, X, Y, Roll, PitchDown);
		const double Travel = Want - RestZ;
		const double Capped = std::max(-Stroke, std::min(Stroke, Travel));
		FWheelSolve R;
		R.Z = RestZ + Capped;
		// Cancel the body's roll, less what the geometry gains.
		R.Camber = -Roll * (1.0 - CamberGain);
		R.Travel = Capped;
		R.bLifted = std::fabs(Travel) > Stroke + 1e-9;
		return R;
	}

	struct FSteer { double Left = 0.0; double Right = 0.0; };

	/**
	 * Ackermann. `Inner` is the signed angle of the inside wheel, right
	 * turns positive: the inside wheel runs the tighter arc and turns
	 * further, by cot(outer) - cot(inner) = track / wheelbase.
	 */
	inline FSteer SteerAngles(double Inner, double Wheelbase, double Track)
	{
		const double A = std::fabs(Inner);
		if (A < 1e-9 || !(Wheelbase > 0.0) || !(Track >= 0.0)) return { Inner, Inner };
		const double Outer = std::atan(Wheelbase / (Wheelbase / std::tan(A) + Track));
		return Inner > 0.0 ? FSteer{ Outer, A } : FSteer{ -A, -Outer };
	}
}
