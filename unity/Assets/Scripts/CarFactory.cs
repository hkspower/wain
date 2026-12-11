using NightRacer.Cars;
using UnityEngine;

// The cars on the road. The game's own cars — the 17 the web build drives,
// read from the GLBs it exports (NightRacer.Cars.CarLibrary) — when their
// files are there; otherwise procedural cars from primitives (body, glass
// cabin, wheels the game spins, emissive light strips), so the port still
// runs from a clean clone. Forward is +Z (local), the root on the ground.
public static class CarFactory
{
    public class Car
    {
        public GameObject Root;
        public Transform[] Wheels;   // fl, fr, rl, rr (nose, rl, rr on the trike)
        public Material TailMat;     // brake flare
        /// <summary>Built dimensions in metres. Callers hang lights and
        /// effects off these rather than hardcoding a nose position — the
        /// silhouettes are 4.30 m to 4.70 m long, so a fixed offset lands
        /// inside the bodywork on the short ones.</summary>
        public float Length, Width, LampHeight;
        /// <summary>The nose's z in the car's own frame. The game's models
        /// keep the web's car origin, which is not the middle of the car
        /// (zeta-300-gtr runs -2.22 to +2.31), so a lamp hung at Length/2
        /// would float; this is where the nose actually is.</summary>
        public float Front;
        /// <summary>Headlamp centres, car frame.</summary>
        public Vector3[] HeadLamps = new Vector3[0];
        /// <summary>The game's model behind this car, or null when it is a
        /// procedural stand-in.</summary>
        public CarRig Rig;

        /// <summary>Roll the wheels through <paramref name="metres"/> of road.
        /// A model rolls each wheel at its own radius; the stand-in at the
        /// game's tyre radius.</summary>
        public void Roll(float metres)
        {
            if (Rig != null) { Rig.Roll(metres); return; }
            foreach (var w in Wheels)
                w.Rotate(metres / WheelRadius * Mathf.Rad2Deg, 0, 0, Space.Self);
        }

        /// <summary>Turn the front wheels, degrees (+ = right). Only a model
        /// steers: the stand-in's wheels have no hub pivot to yaw, so they stay
        /// straight.</summary>
        public void Steer(float degrees)
        {
            if (Rig != null) Rig.Steer(degrees);
        }

        /// <summary>Tail lamps on the brake or at idle.</summary>
        public void SetBrake(bool down)
        {
            if (Rig != null) { Rig.SetBrake(down ? 1f : 0f); return; }
            if (TailMat != null)
                TailMat.SetColor("_EmissionColor", new Color(1f, 0.13f, 0.13f) * (down ? 14f : 3.5f));
        }
    }

    /// <summary>
    /// A car by its catalogue id: the game's own model when CarLibrary has
    /// it loaded, the procedural silhouette otherwise. <paramref name="paint"/>
    /// recolours the model when <paramref name="repaint"/> is set (traffic, a
    /// rival in their colours); the player's car keeps its factory paint.
    /// </summary>
    public static Car Create(string carId, Color paint, Color? accent, BodyStyle style,
        bool attackKit, float lengthM, bool repaint)
    {
        if (!string.IsNullOrEmpty(carId) && CarLibrary.Instance.TryGet(carId, out var model))
        {
            var rig = model.Spawn();
            if (repaint) rig.Repaint(paint);
            rig.SetBrake(0f);
            float lampY = 0f;
            foreach (var h in rig.HeadLamps) lampY += h.y;
            lampY = rig.HeadLamps.Length > 0 ? lampY / rig.HeadLamps.Length : 0.6f;
            return new Car
            {
                Root = rig.gameObject,
                Wheels = rig.Wheels,
                TailMat = rig.TailCore,
                Length = rig.Length,
                Width = rig.Width,
                LampHeight = lampY,
                Front = rig.Front,
                HeadLamps = rig.HeadLamps,
                Rig = rig,
            };
        }
        if (!string.IsNullOrEmpty(carId)) CarLibrary.Instance.Request(carId);
        return Create(paint, accent, style, attackKit, lengthM);
    }

    /// <summary>
    /// Per-silhouette massing, in metres, matching the machine each shape
    /// evokes in the web build: a saloon (4.70 x 1.80), a Z32 300ZX
    /// (4.31 x 1.80), an R34 Skyline (4.60 x 1.79) and an FD RX-7
    /// (4.30 x 1.76). The web build reached these by scaling oversized
    /// profiles; here the boxes are simply authored at the right size.
    /// </summary>
    struct Shape
    {
        public float Length, Width, BodyH, CabinLen, CabinH, CabinZ, CabinRake;
        public float WheelFront, WheelRear;
    }

    /// <summary>The machine each silhouette evokes: its real length and
    /// width. Kept as the REFERENCE rather than as the answer — see
    /// SizeFor, which fits a car to its own card.</summary>
    struct Reference { public float L, W; }

    static Reference ReferenceFor(BodyStyle style)
    {
        switch (style)
        {
            case BodyStyle.ZX: return new Reference { L = 4.525f, W = 1.8f };
            case BodyStyle.GTR: return new Reference { L = 4.6f, W = 1.785f };
            case BodyStyle.RX7: return new Reference { L = 4.285f, W = 1.76f };
            case BodyStyle.Hatch: return new Reference { L = 4.148f, W = 1.735f };
            case BodyStyle.Pony: return new Reference { L = 4.61f, W = 1.824f };
            case BodyStyle.Pickup: return new Reference { L = 5.33f, W = 1.855f };
            case BodyStyle.Super: return new Reference { L = 4.459f, W = 1.924f };
            case BodyStyle.SUV: return new Reference { L = 4.715f, W = 1.875f };
            default: return new Reference { L = 4.805f, W = 1.82f };
        }
    }

    /// <summary>How much of a length change a width follows. Zero would
    /// make every saloon exactly as wide as every other; one is the
    /// uniform scale this replaces; a third is what real fleets do.
    /// Published by the web build at gamedata.bodyShape.lengthExponent
    /// and checked against it by scripts/check-unity-sync.mjs.</summary>
    public const float WidthFollowsLength = 1f / 3f;

    /// <summary>The body width a car of this silhouette and this length
    /// is built to.</summary>
    public static float BodyWidthFor(BodyStyle style, float lengthM)
    {
        var r = ReferenceFor(style);
        return r.W * Mathf.Pow(lengthM / r.L, WidthFollowsLength);
    }

    static Shape ShapeFor(BodyStyle style, float lengthM)
    {
        // Every car built to the length on its OWN card, and to the width
        // that length implies.
        //
        // This was a table of four hand-typed shapes, and it built every
        // car of a silhouette at one size: a 3.95 m Sharq Hatch and a
        // 4.70 m Deera Sedan came out of it identical, because neither
        // the hatch nor the pony was in the switch at all and both fell
        // through to the saloon. The web has fitted each car to its own
        // length for a long time and now fits its width too; this is the
        // same law, off the same numbers.
        var r = ReferenceFor(style);
        float len = lengthM > 1f ? lengthM : r.L;
        float width = BodyWidthFor(style, len);
        // The rest of the massing is still per silhouette and still
        // proportional — a fastback's cabin sits further back whatever
        // the car's length is.
        switch (style)
        {
            case BodyStyle.ZX: // long cab-back wedge, low roof
            case BodyStyle.RX7: // compact, low, bubble canopy
                return new Shape {
                    Length = len, Width = width, BodyH = 0.52f,
                    CabinLen = len * 0.46f, CabinH = 0.40f, CabinZ = -len * 0.14f, CabinRake = -6f,
                    WheelFront = len * 0.335f, WheelRear = -len * 0.33f };
            case BodyStyle.GTR: // boxy, high-decked, upright glass
                return new Shape {
                    Length = len, Width = width, BodyH = 0.62f,
                    CabinLen = len * 0.40f, CabinH = 0.52f, CabinZ = -len * 0.04f, CabinRake = 0f,
                    WheelFront = len * 0.322f, WheelRear = -len * 0.317f };
            case BodyStyle.Pony: // long bonnet, cowl a long way back
                return new Shape {
                    Length = len, Width = width, BodyH = 0.56f,
                    CabinLen = len * 0.38f, CabinH = 0.44f, CabinZ = -len * 0.16f, CabinRake = -4f,
                    WheelFront = len * 0.330f, WheelRear = -len * 0.325f };
            case BodyStyle.Hatch: // short, upright, all cabin
                return new Shape {
                    Length = len, Width = width, BodyH = 0.54f,
                    CabinLen = len * 0.50f, CabinH = 0.54f, CabinZ = -len * 0.06f, CabinRake = 0f,
                    WheelFront = len * 0.330f, WheelRear = -len * 0.325f };
            // A half-tonne single cab: a tall slab body, a SHORT cabin
            // set well forward, and the longest wheelbase in the fleet.
            // The cabin fraction is what carries it — 0.30 against a
            // saloon's 0.447 — because everything behind the cab is bed
            // rather than car.
            case BodyStyle.Pickup:
                return new Shape {
                    Length = len, Width = width, BodyH = 0.70f,
                    CabinLen = len * 0.30f, CabinH = 0.56f, CabinZ = len * 0.04f, CabinRake = 0f,
                    WheelFront = len * 0.303f, WheelRear = -len * 0.295f };
            // Mid-engined: the cabin is FORWARD of centre, which is the
            // sign that flips against every other silhouette here.
            case BodyStyle.Super:
                return new Shape {
                    Length = len, Width = width, BodyH = 0.48f,
                    CabinLen = len * 0.42f, CabinH = 0.36f, CabinZ = len * 0.02f, CabinRake = -8f,
                    WheelFront = len * 0.300f, WheelRear = -len * 0.308f };
            // A two-box on a raised floor: the tallest body after the
            // truck, and the LONGEST cabin in the fleet — 0.62 of the
            // length against a saloon's 0.447 — because the glass runs
            // from the cowl to a tailgate with no boot behind it.
            case BodyStyle.SUV:
                return new Shape {
                    Length = len, Width = width, BodyH = 0.68f,
                    CabinLen = len * 0.62f, CabinH = 0.60f, CabinZ = -len * 0.10f, CabinRake = 0f,
                    WheelFront = len * 0.309f, WheelRear = -len * 0.301f };
            default: // saloon
                return new Shape {
                    Length = len, Width = width, BodyH = 0.58f,
                    CabinLen = len * 0.447f, CabinH = 0.50f, CabinZ = -len * 0.053f, CabinRake = 0f,
                    WheelFront = len * 0.311f, WheelRear = -len * 0.306f };
        }
    }

    /// <summary>Tyre radius in metres. GameController rolls the wheels at
    /// this rate — a mismatch here makes every car look like it is
    /// slipping its tyres.
    ///
    /// Generated, not typed. It was typed: 0.33 here against the web's
    /// 0.375 and the Unreal port's 0.40, so one car had three sizes of
    /// wheel across the three builds and this one spun them 12% fast.
    /// Nothing in this file may hold a number the web build also
    /// holds.</summary>
    public const float WheelRadius = GRNData.TyreRadius;

    public static Car Create(Color body, Color? accent = null,
        BodyStyle style = BodyStyle.Sedan, bool attackKit = false,
        // The length on this car's own card. Zero falls back to the
        // silhouette's reference machine, which is what every car used to
        // get whether it was a supermini or a pickup.
        float lengthM = 0f)
    {
        var root = new GameObject("Car");
        var s = ShapeFor(style, lengthM);
        var car = new Car { Root = root, Length = s.Length, Width = s.Width, Front = s.Length * 0.5f };
        // Every material below is minted for this car alone, so the car
        // owns it: MaterialOwner destroys the set with the GameObject.
        // Without it each respawned rival left its paint, glass, lamps and
        // wheels behind as native objects for the rest of the session.
        var own = MaterialOwner.On(root);

        var bodyMat = own.Own(Mats.CarPaint(body));
        var glassMat = own.Own(Mats.Lit(new Color(0.05f, 0.07f, 0.1f), 0.9f, 0.97f));

        float halfL = s.Length * 0.5f;
        float bodyY = 0.30f + s.BodyH * 0.5f;
        Box(root, "Body", new Vector3(0, bodyY, 0), new Vector3(s.Width, s.BodyH, s.Length), bodyMat);
        Box(root, "Hood", new Vector3(0, bodyY + s.BodyH * 0.5f, halfL * 0.68f),
            new Vector3(s.Width * 0.97f, 0.26f, s.Length * 0.24f), bodyMat);
        Box(root, "Trunk", new Vector3(0, bodyY + s.BodyH * 0.5f, -halfL * 0.74f),
            new Vector3(s.Width * 0.97f, 0.24f, s.Length * 0.19f), bodyMat);
        // Raking the box rotates it about its own centre, which lifts the
        // leading edge clear of the deck and leaves a gap you can see
        // through. Dropping it by the sagitta the rotation introduces
        // keeps the glasshouse sitting on the body.
        float rakeRad = Mathf.Abs(s.CabinRake) * Mathf.Deg2Rad;
        float rakeLift = Mathf.Sin(rakeRad) * s.CabinLen * 0.5f;
        var cabin = Box(root, "Cabin",
            new Vector3(0, bodyY + s.BodyH * 0.5f + s.CabinH * 0.5f - rakeLift * 0.5f, s.CabinZ),
            new Vector3(s.Width * 0.88f, s.CabinH, s.CabinLen), glassMat);
        cabin.transform.localRotation = Quaternion.Euler(s.CabinRake, 0, 0);

        // Factory time-attack aero — the Efreet RX Kai's swan wing and
        // splitter. Geometry only; the kit is part of the car, not a mod.
        if (attackKit)
        {
            Box(root, "Splitter", new Vector3(0, 0.16f, halfL + 0.12f),
                new Vector3(s.Width * 1.05f, 0.04f, 0.5f),
                own.Own(Mats.Lit(new Color(0.06f, 0.07f, 0.08f), 0.35f, 0.5f)));
            var dark = own.Own(Mats.Lit(new Color(0.06f, 0.07f, 0.08f), 0.35f, 0.5f));
            foreach (float sx in new[] { -0.5f, 0.5f })
                Box(root, "WingStay", new Vector3(sx, 1.15f, -halfL + 0.25f),
                    new Vector3(0.05f, 0.55f, 0.2f), dark);
            Box(root, "Wing", new Vector3(0, 1.46f, -halfL + 0.1f),
                new Vector3(s.Width * 1.08f, 0.05f, 0.5f), bodyMat);
            foreach (float sx in new[] { -1f, 1f })
                Box(root, "Endplate", new Vector3(sx * s.Width * 0.54f, 1.46f, -halfL + 0.1f),
                    new Vector3(0.03f, 0.3f, 0.54f), dark);
        }

        // The stripe only reads on the upright saloon deck; on the
        // fastbacks it would run straight through the glass.
        if (accent.HasValue && style == BodyStyle.Sedan)
            Box(root, "Stripe", new Vector3(0, bodyY + s.BodyH * 0.5f + 0.01f, 0),
                new Vector3(0.5f, 0.04f, s.Length * 1.005f),
                own.Own(Mats.Lit(accent.Value, 0.2f, 0.6f)));

        // HDR intensities so the bloom pass actually blooms them
        var headMat = own.Own(Mats.Emissive(new Color(1f, 0.96f, 0.81f), 6f));
        float lampY = bodyY + s.BodyH * 0.22f;
        if (style == BodyStyle.ZX)
        {
            // Z32 signature: one flush bar across the whole nose
            Box(root, "Headlight", new Vector3(0, lampY, halfL - 0.02f),
                new Vector3(s.Width * 0.84f, 0.10f, 0.06f), headMat);
        }
        else
        {
            foreach (float sx in new[] { -0.62f, 0.62f })
                Box(root, "Headlight", new Vector3(sx, lampY, halfL - 0.02f),
                    new Vector3(0.46f, 0.13f, 0.06f), headMat);
        }

        car.LampHeight = lampY;
        car.HeadLamps = style == BodyStyle.ZX
            ? new[] { new Vector3(-s.Width * 0.3f, lampY, halfL), new Vector3(s.Width * 0.3f, lampY, halfL) }
            : new[] { new Vector3(-0.62f, lampY, halfL), new Vector3(0.62f, lampY, halfL) };
        car.TailMat = own.Own(Mats.Emissive(new Color(1f, 0.13f, 0.13f), 3.5f));
        Box(root, "Taillight", new Vector3(0, lampY + 0.08f, -halfL + 0.02f),
            new Vector3(s.Width * 0.92f, 0.1f, 0.06f), car.TailMat);

        // The Z32 nose is famously grille-less; so is the FD's
        if (style != BodyStyle.ZX && style != BodyStyle.RX7)
            Box(root, "Grille", new Vector3(0, bodyY - s.BodyH * 0.15f, halfL - 0.01f),
                new Vector3(1.05f, 0.17f, 0.06f),
                own.Own(Mats.Lit(new Color(0.05f, 0.05f, 0.06f), 0.3f, 0.4f)));

        var wheelMat = own.Own(Mats.Lit(new Color(0.05f, 0.05f, 0.06f), 0.2f, 0.25f));
        var rimMat = own.Own(Mats.Lit(new Color(0.78f, 0.8f, 0.84f), 0.95f, 0.85f));
        var wheels = new Transform[4];
        // 0.66 m tyres, the real diameter for this class of car
        float wx = s.Width * 0.47f, wr = WheelRadius;
        var slots = new[]
        {
            new Vector3(-wx, wr, s.WheelFront), new Vector3(wx, wr, s.WheelFront),
            new Vector3(-wx, wr, s.WheelRear),  new Vector3(wx, wr, s.WheelRear),
        };
        for (int i = 0; i < 4; i++)
        {
            // The hub, unrotated, is what the game spins (about local X,
            // the axle). The cylinder hangs under it turned onto its side.
            // Spinning the turned cylinder itself, as this used to, spun it
            // about the car's vertical: tyres turning like coins on a table.
            var hub = new GameObject("Wheel").transform;
            hub.SetParent(root.transform, false);
            hub.localPosition = slots[i];
            var w = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            w.name = "Tyre";
            CarModel.Kill(w.GetComponent<Collider>());
            w.transform.SetParent(hub, false);
            w.transform.localRotation = Quaternion.Euler(0, 0, 90);
            w.transform.localScale = new Vector3(wr * 2f, 0.13f, wr * 2f);
            w.GetComponent<MeshRenderer>().sharedMaterial = wheelMat;
            wheels[i] = hub;

            // Rim face so the wheel reads as an alloy, not a black puck
            var rim = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            rim.name = "Rim";
            CarModel.Kill(rim.GetComponent<Collider>());
            rim.transform.SetParent(w.transform, false);
            rim.transform.localScale = new Vector3(0.62f, 1.04f, 0.62f);
            rim.GetComponent<MeshRenderer>().sharedMaterial = rimMat;
        }
        car.Wheels = wheels;

        // Every mesh casts; the contact blob below must not
        foreach (var r in root.GetComponentsInChildren<MeshRenderer>())
        {
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            r.receiveShadows = true;
        }

        // Contact shadow — grounds the car even where the moon shadow is soft
        var blob = GameObject.CreatePrimitive(PrimitiveType.Quad);
        blob.name = "ContactShadow";
        CarModel.Kill(blob.GetComponent<Collider>());
        blob.transform.SetParent(root.transform, false);
        blob.transform.localPosition = new Vector3(0, 0.035f, 0);
        blob.transform.localRotation = Quaternion.Euler(90, 0, 0);
        blob.transform.localScale = new Vector3(s.Width * 1.45f, s.Length * 1.18f, 1f);
        var br = blob.GetComponent<MeshRenderer>();
        br.sharedMaterial = own.Own(Mats.AlphaBlend(Color.white, Mats.Blob()));
        br.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        br.receiveShadows = false;

        // On the car layer, like the game's own models (CarModel.Spawn):
        // the reflection probe leaves the cars out of the street it
        // captures, the camera culls them at its car distance and the moon
        // stops drawing their shadows sooner. A stand-in on Default was in
        // the probe's own capture — mirrored in the paint it sat next to —
        // and cast moon shadow from across the city.
        CarModel.SetLayer(root, CarModel.CarLayer);

        return car;
    }

    static GameObject Box(GameObject parent, string name, Vector3 pos, Vector3 size, Material mat)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name = name;
        CarModel.Kill(go.GetComponent<Collider>());
        go.transform.SetParent(parent.transform, false);
        go.transform.localPosition = pos;
        go.transform.localScale = size;
        go.GetComponent<MeshRenderer>().sharedMaterial = mat;
        return go;
    }

}
