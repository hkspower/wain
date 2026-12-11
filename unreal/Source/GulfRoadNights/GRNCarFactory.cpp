#include "GRNCarFactory.h"
#include "GRNMotion.h"
#include "GRNHeroArt.h"
#include "GRNPaint.h"
#include "GRNGraphics.h"
#include "Components/StaticMeshComponent.h"
#include "Components/SpotLightComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Engine/StaticMesh.h"
#include "GameFramework/Actor.h"

namespace
{
	UStaticMesh* Cube()
	{
		static UStaticMesh* M = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
		return M;
	}
	UStaticMesh* Cyl()
	{
		static UStaticMesh* M = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
		return M;
	}

	// Engine basic shapes are 100 uu across, so Scale is metres directly.
	UStaticMeshComponent* Box(AActor* Owner, USceneComponent* Parent,
		FVector PosM, FVector SizeM, UMaterialInterface* Mat, FRotator Rot = FRotator::ZeroRotator)
	{
		UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(Owner);
		C->SetStaticMesh(Cube());
		C->RegisterComponent();
		C->AttachToComponent(Parent, FAttachmentTransformRules::KeepRelativeTransform);
		C->SetRelativeLocation(PosM * 100.f);
		C->SetRelativeRotation(Rot);
		C->SetRelativeScale3D(SizeM);
		if (Mat) C->SetMaterial(0, Mat);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		return C;
	}

	UMaterialInstanceDynamic* Mid(AActor* Owner, FLinearColor Color)
	{
		UMaterialInterface* Base = Cube() ? Cube()->GetMaterial(0) : nullptr;
		if (!Base) return nullptr;
		UMaterialInstanceDynamic* M = UMaterialInstanceDynamic::Create(Base, Owner);
		M->SetVectorParameterValue(TEXT("Color"), Color);
		return M;
	}
}

/**
 * The machine each silhouette evokes, and how much of a length change a
 * width follows.
 *
 * The same numbers the web build carries and publishes at
 * gamedata.bodyShape. A zero exponent would make every saloon exactly as
 * wide as every other; one is the uniform scale that left a 3.95 m hatch
 * 12% narrower than the class it belongs to; a third is what real fleets
 * do.
 */
static constexpr float GRN_WIDTH_FOLLOWS_LENGTH = 1.f / 3.f;

/**
 * The tyre's rolling radius, metres, before the presence scale.
 *
 * Published by the web at gamedata.bodyShape.tyreRadiusM, and it is
 * published because all three builds had invented their own: this file
 * carried 0.40 in two places, the Unity port carried 0.33, and the web
 * derives 0.375. One car, three sizes of wheel, spun at three different
 * rates — and the comment beside the old literal said "Tire radius
 * approximately 0.40 m", which was true of nothing.
 */
static constexpr float GRN_TYRE_RADIUS_M = 0.375f;

static float StyleRefLength(EGRNBodyStyle Style)
{
	switch (Style)
	{
	case EGRNBodyStyle::ZX: return 4.525f;
	case EGRNBodyStyle::GTR: return 4.6f;
	case EGRNBodyStyle::RX7: return 4.285f;
	case EGRNBodyStyle::Hatch: return 4.148f;
	case EGRNBodyStyle::Pony: return 4.61f;
	case EGRNBodyStyle::Pickup: return 5.33f;
	case EGRNBodyStyle::Super: return 4.459f;
	case EGRNBodyStyle::SUV: return 4.715f;
	default: return 4.805f;
	}
}

static float StyleRefWidth(EGRNBodyStyle Style)
{
	switch (Style)
	{
	case EGRNBodyStyle::ZX: return 1.8f;
	case EGRNBodyStyle::GTR: return 1.785f;
	case EGRNBodyStyle::RX7: return 1.76f;
	case EGRNBodyStyle::Hatch: return 1.735f;
	case EGRNBodyStyle::Pony: return 1.824f;
	case EGRNBodyStyle::Pickup: return 1.855f;
	case EGRNBodyStyle::Super: return 1.924f;
	case EGRNBodyStyle::SUV: return 1.875f;
	default: return 1.82f;
	}
}

FGRNCarRig GRNCarFactory::Build(AActor* Parent, USceneComponent* AttachTo,
	EGRNBodyStyle Style, FLinearColor Paint, bool bWing, bool bAttackKit, float LengthM,
	const FGRNHeroAssets* Hero, float PaintMetal, EGRNFinish Finish, const TCHAR* CarId)
{
	FGRNCarRig Rig;
	// The body paint: the Substrate clear coat when the project has it,
	// and otherwise exactly the basic-shape MID this line always made —
	// GRNPaint decides, once, and says which. Only the BODY paint goes
	// through it; the trim, glass, lens and wheel MIDs below are not paint
	// and stay on the basic material. `Color` is the respray parameter on
	// either path, so Rig.PaintParam needs no branch.
	const float Metal = PaintMetal >= 0.f ? PaintMetal : GRNPaint::Metalness(Paint.ToFColor(/*bSRGB=*/true));
	Rig.PaintMid = GRNPaint::CreatePaintMid(Parent, Cube() ? Cube()->GetMaterial(0) : nullptr,
		Paint, Metal, Finish);
	UMaterialInstanceDynamic* Dark = Mid(Parent, FLinearColor(0.02f, 0.02f, 0.025f));
	UMaterialInstanceDynamic* Glass = Mid(Parent, FLinearColor(0.03f, 0.04f, 0.06f));
	Rig.TailMid = Mid(Parent, FLinearColor(0.6f, 0.05f, 0.05f));

	// The art this car wears. The actor's own Hero Assets is an OVERRIDE
	// and wins; whatever it leaves empty is filled from the
	// per-silhouette table in GRNHeroArt.cpp. On a project that has
	// imported nothing the table fills nothing, and every car below is
	// the primitive it always was.
	//
	// A local copy rather than reading through `Hero`, so the table can
	// supply art to an actor that set none — and so the slot reads later
	// on cannot dereference a null Hero.
	FGRNHeroAssets Art;
	if (Hero) { Art = *Hero; }
	GRNHeroArt::ApplyDefaults(Style, Art, CarId);

	// Loaded here and not before, so a project that never imported any
	// still builds and cooks; a reference that fails to load falls
	// through to the primitives with a warning rather than an invisible
	// car.
	UStaticMesh* HeroBody = Art.HasBody() ? Art.Body.LoadSynchronous() : nullptr;
	UStaticMesh* HeroWheel = !Art.Wheel.IsNull() ? Art.Wheel.LoadSynchronous() : nullptr;
	if (Art.HasBody() && !HeroBody)
	{
		UE_LOG(LogTemp, Warning, TEXT("GRNCarFactory: hero body %s did not load; building primitives"),
			*Art.Body.ToString());
	}
	// Symmetric with the body above. This was silent, so a wheel that
	// failed to load left a hero body sitting on primitive cylinders with
	// nothing anywhere saying why.
	if (!Art.Wheel.IsNull() && !HeroWheel)
	{
		UE_LOG(LogTemp, Warning,
			TEXT("GRNCarFactory: hero wheel %s did not load; keeping the primitive cylinders"),
			*Art.Wheel.ToString());
	}

	// Web-build proportions × the 1.12 presence factor. Forward = +X.
	const float K = 1.12f;
	// The RX7 shares the Z's cab-back massing at primitive fidelity
	const bool bZX = Style == EGRNBodyStyle::ZX || Style == EGRNBodyStyle::RX7;
	const bool bGTR = Style == EGRNBodyStyle::GTR;

	// The size of the car, from the card of the car.
	//
	// This was one length for the fastbacks and one for everything else,
	// and — the part that mattered — ONE WIDTH, 1.9 m, for every machine
	// in the game. A supermini and a pickup came out of here the same
	// width. The web fits each car to the length on its own card and then
	// fits the width to it, because width is neither a constant per class
	// nor a slave to length: a longer car in a class is a little wider,
	// and the exponent is the whole of that claim.
	//
	// The reference machines and the exponent are published at
	// gamedata.bodyShape, so a car added to the roster is sized correctly
	// here without anybody editing this file.
	const float RefLen = StyleRefLength(Style);
	const float RefWidth = StyleRefWidth(Style);
	const float CarLen = LengthM > 1.f ? LengthM : RefLen;
	const float CarWidth = RefWidth * FMath::Pow(CarLen / RefLen, GRN_WIDTH_FOLLOWS_LENGTH);

	const float BodyLen = CarLen * K;
	const float BodyH = (bZX ? 0.62f : bGTR ? 0.76f : 0.72f) * K;
	const float TailX = -BodyLen * 0.5f;

	if (HeroBody)
	{
		// The scan, fitted to the length on the card: uniform scale so its
		// X extent is the car's length, standing on the road at Z 0. Its
		// own aero, lamps and glass come with it; the primitive kit and
		// wing are NOT layered on top of art that already has them.
		UStaticMeshComponent* Shell = NewObject<UStaticMeshComponent>(Parent);
		Shell->SetStaticMesh(HeroBody);
		Shell->RegisterComponent();
		Shell->AttachToComponent(AttachTo, FAttachmentTransformRules::KeepRelativeTransform);
		const FBox Bounds = HeroBody->GetBoundingBox();
		const FVector Size = Bounds.GetSize();
		const float Fit = Size.X > 1.f ? (BodyLen * 100.f) / Size.X : 1.f;
		Shell->SetRelativeScale3D(FVector(Fit));
		Shell->SetRelativeLocation(FVector(-Bounds.GetCenter().X * Fit, -Bounds.GetCenter().Y * Fit, -Bounds.Min.Z * Fit));
		// A dynamic instance OF THE MATERIAL THE ART ALREADY HAS, rather
		// than the engine-cube MID made at the top of this function.
		// CreateDynamicMaterialInstance parents the instance to whatever
		// occupies the slot, so every map the import was authored with
		// survives and only the named parameter moves. What this used to
		// do — SetMaterial with the cube MID — threw the import away and
		// rendered a scanned car flat engine grey. Runs after
		// SetStaticMesh, because the slot belongs to the mesh.
		Rig.PaintMid = (Art.PaintSlot >= 0 && Art.PaintSlot < Shell->GetNumMaterials())
			? Shell->CreateDynamicMaterialInstance(Art.PaintSlot)
			: nullptr;
		Rig.PaintParam = Art.PaintParam;
		if (Rig.PaintMid && !Rig.PaintParam.IsNone())
		{
			Rig.PaintMid->SetVectorParameterValue(Rig.PaintParam, Paint);
		}
		Rig.TailMid = (Art.TailSlot >= 0 && Art.TailSlot < Shell->GetNumMaterials())
			? Shell->CreateDynamicMaterialInstance(Art.TailSlot)
			: nullptr;
		Rig.TailParam = Art.TailParam;
		Shell->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	}
	else
	{
	// Lower body: one long slab, nose/tail wedges per silhouette
	Box(Parent, AttachTo, FVector(0, 0, 0.30f * K + BodyH * 0.5f),
		FVector(BodyLen, CarWidth * K, BodyH), Rig.PaintMid);

	// Glasshouse: cab-back fastback on the ZX, upright box otherwise
	const float CabLen = (bZX ? 2.2f : 1.9f) * K;
	const float CabX = (bZX ? -0.7f : -0.15f) * K;
	const float CabH = (bZX ? 0.42f : 0.5f) * K;
	Box(Parent, AttachTo, FVector(CabX, 0, 0.30f * K + BodyH + CabH * 0.5f),
		FVector(CabLen, CarWidth * 0.816f * K, CabH), Glass,
		FRotator(bZX ? -6.f : 0.f, 0.f, 0.f));

	// Nose wedge
	Box(Parent, AttachTo, FVector(BodyLen * 0.5f - 0.25f * K, 0, 0.30f * K + BodyH * 0.72f),
		FVector(0.7f * K, CarWidth * 0.974f * K, BodyH * 0.5f), Rig.PaintMid,
		FRotator(bZX ? 9.f : 5.f, 0.f, 0.f));

	// Tail lamps: quad rings on the coupe, a full-width band otherwise
	if (bGTR)
	{
		for (float Y : { -0.72f, -0.44f, 0.44f, 0.72f })
		{
			UStaticMeshComponent* Ring = Box(Parent, AttachTo,
				FVector(TailX - 0.02f * K, Y * K, 0.84f * K), FVector(0.04f, 0.21f, 0.21f), Rig.TailMid);
			Ring->SetStaticMesh(Cyl());
			Ring->SetRelativeRotation(FRotator(0.f, 0.f, 90.f));
		}
	}
	else
	{
		Box(Parent, AttachTo, FVector(TailX - 0.02f * K, 0, (bZX ? 0.66f : 0.78f) * K),
			FVector(0.06f, 1.78f * K, 0.13f), Rig.TailMid);
	}

	// Factory time-attack aero: swan-neck wing, splitter, canards, skirts.
	// The kit's wing replaces the garage part — never two wings.
	if (bAttackKit)
	{
		// Swan-neck GT wing well above the deck
		Box(Parent, AttachTo, FVector(TailX + 0.05f * K, 0, 1.62f * K),
			FVector(0.5f, 1.95f * K, 0.05f), Rig.PaintMid, FRotator(-10.f, 0.f, 0.f));
		for (float Y : { -0.55f, 0.55f })
		{
			Box(Parent, AttachTo, FVector(TailX + 0.12f * K, Y * K, 1.28f * K),
				FVector(0.2f, 0.05f, 0.6f), Dark, FRotator(9.f, 0.f, 0.f));
		}
		for (float Y : { -0.99f, 0.99f })
		{
			Box(Parent, AttachTo, FVector(TailX + 0.05f * K, Y * K, 1.62f * K),
				FVector(0.54f, 0.03f, 0.3f), Dark);
		}
		// Front splitter past the bumper, canards on the corners
		Box(Parent, AttachTo, FVector(BodyLen * 0.5f - 0.1f * K, 0, 0.14f * K),
			FVector(0.7f, 1.95f * K, 0.035f), Dark);
		for (float Side : { -1.f, 1.f })
		{
			for (float Z : { 0.34f, 0.47f })
			{
				Box(Parent, AttachTo, FVector(BodyLen * 0.5f - 0.16f * K, Side * 0.85f * K, Z * K),
					FVector(0.18f, 0.3f, 0.02f), Dark, FRotator(-14.f, 0.f, Side * 17.f));
			}
		}
		// Side skirts along the rockers
		for (float Side : { -1.f, 1.f })
		{
			Box(Parent, AttachTo, FVector(0, Side * 0.93f * K, 0.16f * K),
				FVector(2.7f * K, 0.08f, 0.1f), Dark);
		}
	}
	// Optional GT wing — the player's choice, never forced
	else if (bWing)
	{
		Box(Parent, AttachTo, FVector(TailX + 0.15f * K, 0, (bGTR ? 1.31f : 1.25f) * K),
			FVector(0.42f, 1.8f * K, 0.05f), Rig.PaintMid, FRotator(-7.f, 0.f, 0.f));
		for (float Y : { -0.62f, 0.62f })
		{
			Box(Parent, AttachTo, FVector(TailX + 0.18f * K, Y * K, 1.1f * K),
				FVector(0.16f, 0.06f, 0.26f), Dark);
		}
	}
	} // primitives

	// Wheels: cylinders on their sides, fronts forward per style stance.
	// The attack kit runs forged bronze; everything else gunmetal dark.
	UMaterialInstanceDynamic* WheelMat =
		bAttackKit ? Mid(Parent, FLinearColor(0.38f, 0.22f, 0.07f)) : Dark;
	const float WzF = (bZX ? 1.52f : bGTR ? 1.45f : 1.42f) * K;
	const float WzR = -(bZX ? 1.48f : bGTR ? 1.45f : 1.42f) * K;
	// A body baked out of a skeletal vehicle rig already has its wheels
	// in it — they were bones on the skeleton — so building four more
	// puts a second set inside the arches. Rig.Wheels then stays empty,
	// which SpinWheels and the teardown in BuildRig both handle.
	const bool bSkipWheels = HeroBody && Art.bBodyHasWheels;
	for (const FVector2D& W : { FVector2D(WzF, -0.94f * K), FVector2D(WzF, 0.94f * K),
	                            FVector2D(WzR, -0.94f * K), FVector2D(WzR, 0.94f * K) })
	{
		if (bSkipWheels) break;
		UStaticMeshComponent* Wheel = NewObject<UStaticMeshComponent>(Parent);
		Wheel->RegisterComponent();
		Wheel->AttachToComponent(AttachTo, FAttachmentTransformRules::KeepRelativeTransform);
		Wheel->SetRelativeLocation(FVector(W.X, W.Y, GRN_TYRE_RADIUS_M * K) * 100.f);
		if (HeroWheel)
		{
			// The art's wheel, scaled to the diameter the primitive had so
			// the hub height above stays right; mirrored onto the far side
			// so the face is outboard on both.
			Wheel->SetStaticMesh(HeroWheel);
			Rig.bHeroWheels = true;
			const FVector Size = HeroWheel->GetBoundingBox().GetSize();
			// To the DIAMETER the hub height above is placed from, not to
			// a typed 0.8: 0.8 * K is 89.6 cm across while the hub sits at
			// GRN_TYRE_RADIUS_M * K = 42 cm, which wants 84. An imported
			// wheel came out 6.67% oversize and buried 2.8 cm of itself in
			// the road, and since SpinWheels rolls at SpeedMs / 0.375 the
			// tread slipped against the tarmac the whole time.
			const float Fit =
				Size.Z > 1.f ? (2.f * GRN_TYRE_RADIUS_M * K * 100.f) / Size.Z : 1.f;
			Wheel->SetRelativeScale3D(FVector(Fit, W.Y < 0.f ? -Fit : Fit, Fit));
			if (Art.WheelSlot >= 0 && Art.WheelSlot < Wheel->GetNumMaterials())
			{
				Wheel->SetMaterial(Art.WheelSlot, WheelMat);
			}
		}
		else
		{
			Wheel->SetStaticMesh(Cyl());
			Wheel->SetRelativeRotation(FRotator(0.f, 0.f, 90.f));
			// Diameter on the cylinder's circular section — its local X
			// and Y — and the tyre's width on its own axis, local Z. That
			// axis is the axle: Roll 90° lays it along Y, and SpinWheels
			// yaws about it for exactly this reason.
			//
			// These were the other way round. Unity's primitive cylinder
			// is axial on local Y and Unreal's on local Z, so the Unity
			// port's correct `new Vector3(wr * 2f, 0.13f, wr * 2f)`
			// (CarFactory.cs:257) carried straight across put the WIDTH on
			// a cross-section axis. Every wheel in the game came out an
			// ellipse — 89.6 cm fore-aft, 32.5 cm tall, 89.6 cm wide —
			// floating 26 cm clear of a hub sitting at 42 cm. Read rather
			// than seen: this port did not compile at all until recently,
			// so nobody had run it to notice.
			//
			// 2 * GRN_TYRE_RADIUS_M rather than the 0.8 that was typed
			// here: the diameter is the radius the web build publishes,
			// doubled — and it is the same figure the hub height on the
			// line above is placed from, which is what makes the tyre
			// meet the road instead of hovering over it or sinking into
			// it. A third hand-typed radius is how they drift apart.
			Wheel->SetRelativeScale3D(FVector(2.f * GRN_TYRE_RADIUS_M * K,
				2.f * GRN_TYRE_RADIUS_M * K, 0.29f * K));
			Wheel->SetMaterial(0, WheelMat);
		}
		Wheel->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Rig.Wheels.Add(Wheel);
		FGRNCarRig::FWheelPose Pose;
		Pose.Rest = Wheel->GetRelativeLocation();
		Pose.Base = Wheel->GetRelativeRotation().Quaternion();
		Pose.bSteers = W.X > 0.f;
		Rig.Poses.Add(Pose);
	}

	Rig.WheelbaseM = WzF - WzR;
	Rig.TrackM = 1.88f * K;

	// Headlight beam, warm like the web build.
	//
	// Movable, and said so BEFORE it registers: a light component's own
	// default is Stationary, which on a car that never stops moving tells
	// the renderer the light will not move. With nothing baked in this
	// project that happened to draw like a dynamic light; a shadowed one
	// should not lean on it.
	Rig.Headlight = NewObject<USpotLightComponent>(Parent);
	Rig.Headlight->SetMobility(EComponentMobility::Movable);
	Rig.Headlight->RegisterComponent();
	Rig.Headlight->AttachToComponent(AttachTo, FAttachmentTransformRules::KeepRelativeTransform);
	Rig.Headlight->SetRelativeLocation(FVector(BodyLen * 0.5f, 0, 1.1f * K) * 100.f);
	Rig.Headlight->SetRelativeRotation(FRotator(-6.f, 0.f, 0.f));
	Rig.Headlight->SetIntensity(20000.f);
	Rig.Headlight->SetLightColor(FColor(0xFF, 0xF2, 0xCC));
	Rig.Headlight->SetOuterConeAngle(28.f);
	Rig.Headlight->SetAttenuationRadius(9000.f);
	// A lamp the size of a lamp: 9 cm, half a reflector headlamp's lens.
	// A point source puts a pinprick in another car's clear coat; a real
	// one puts the lamp there. A shading parameter, not a shadow — there
	// is no extra pass for it, so it is set whether or not MegaLights is.
	Rig.Headlight->SetSourceRadius(9.f);
	// Shadowed only where MegaLights is drawing it. Thirty-odd shadowed
	// spot lights are a fixed per-pixel cost under MegaLights and thirty-
	// odd shadow maps without it — the same reasoning, and the same
	// switch, as the street lamps in GRNWorldBuilder; and like them it
	// follows the switch if it changes while the car is on the road.
	GRNGraphics::FollowMegaLights(Rig.Headlight);

	return Rig;
}

void GRNCarFactory::SpinWheels(FGRNCarRig& Rig, float SpeedMs, float Dt)
{
	// Spin only: straight, level, and on the springs' rest heights — which
	// is what a rival or a civilian gets until it is handed an attitude.
	MoveWheels(Rig, SpeedMs, Dt, 0.f, 0.0, 0.0);
}

void GRNCarFactory::MoveWheels(FGRNCarRig& Rig, float SpeedMs, float Dt, float SteerRad,
	double Roll, double PitchDown)
{
	// The tyre the web publishes -> degrees per second at road speed
	const float DegPerSec = FMath::RadiansToDegrees(SpeedMs / GRN_TYRE_RADIUS_M);
	// Ackermann from the car's own wheelbase and track. With no pair to
	// steer (a body baked with its wheels) this is never read.
	const GRNMotion::FSteer St = GRNMotion::SteerAngles(SteerRad, Rig.WheelbaseM, Rig.TrackM);
	for (int32 i = 0; i < Rig.Wheels.Num(); ++i)
	{
		UStaticMeshComponent* W = Rig.Wheels[i];
		if (!W || !Rig.Poses.IsValidIndex(i)) continue;
		FGRNCarRig::FWheelPose& P = Rig.Poses[i];
		P.SpinDeg = FMath::Fmod(P.SpinDeg + DegPerSec * Dt, 360.f);

		// Where this hub goes so its contact patch stays on the road while
		// the shell leans over it. Metres in, centimetres out; Y is to the
		// right, so a left wheel has negative Y.
		const double RestZ = P.Rest.Z * 0.01;
		const GRNMotion::FWheelSolve Hub = GRNMotion::SolveWheel(
			RestZ, P.Rest.X * 0.01, P.Rest.Y * 0.01, Roll, PitchDown);
		W->SetRelativeLocation(FVector(P.Rest.X, P.Rest.Y, (float)(Hub.Z * 100.0)));

		// Steer about the hub's vertical, camber about the steered
		// longitudinal axis, then spin about the axle that results: the
		// knuckle in the order the metal has it. The primitive cylinder
		// spins about its own Z (it is rolled onto its side), a hero wheel
		// about its Y.
		const float SteerDeg = P.bSteers
			? FMath::RadiansToDegrees((float)(P.Rest.Y < 0.f ? St.Left : St.Right))
			: 0.f;
		const FQuat Steer = FRotator(0.f, SteerDeg, 0.f).Quaternion();
		const FQuat Camber = FRotator(0.f, 0.f, FMath::RadiansToDegrees((float)Hub.Camber)).Quaternion();
		const FQuat Spin = Rig.bHeroWheels
			? FRotator(P.SpinDeg, 0.f, 0.f).Quaternion()
			: FRotator(0.f, P.SpinDeg, 0.f).Quaternion();
		W->SetRelativeRotation(Steer * Camber * P.Base * Spin);
	}
}

void GRNCarFactory::SetBraking(const FGRNCarRig& Rig, bool bBraking)
{
	// The parameter the rig recorded, not a name typed here: `Color` is
	// right for the primitive lens because the engine's basic-shape
	// material declares it, and is almost certainly wrong for an
	// imported one. None means nobody has said what this art calls its
	// lamp colour, and a brake flare that silently does nothing is worse
	// than one that visibly does not exist.
	if (Rig.TailMid && !Rig.TailParam.IsNone())
	{
		Rig.TailMid->SetVectorParameterValue(Rig.TailParam,
			bBraking ? FLinearColor(3.5f, 0.12f, 0.12f) : FLinearColor(0.6f, 0.05f, 0.05f));
	}
}
