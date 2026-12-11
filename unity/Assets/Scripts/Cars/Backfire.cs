using UnityEngine;

namespace NightRacer.Cars
{
    /// <summary>
    /// The rear exhaust backfire. A flame leaves each pipe on a hard lift at
    /// speed, and on an upshift taken under power. The web build does this in
    /// src/game/engine.ts (the flameFx pool and the backfire rule); the
    /// constants below are the same numbers.
    ///
    /// Positions are estimates: the pipe tips are built inside the car's
    /// procedural body, not read back from the model, so the flame sits at the
    /// rear face, at the car's own width and a pipe height of 0.26 m. Check the
    /// placement on the car in the editor before trusting it.
    /// </summary>
    public sealed class Backfire
    {
        // The same constants as engine.ts.
        const float LiftRate = 6f;        // throttle drop per second that counts as a lift
        const float Lockout = 0.25f;      // one lift, one bang (seconds)
        const float MinSpeed = 14f;       // m/s; below this the pipe does not light
        const float ShiftThrottle = 0.6f; // throttle held through an upshift

        // Pipe height and the spread of the two tips, as fractions of the car's width.
        const float PipeHeight = 0.26f;
        const float TipSpread = 0.22f;
        const float TipBack = 0.04f;

        readonly Transform[] tips;
        readonly ParticleSystem[] systems;
        readonly Transform carRoot;
        float lastThrottle;
        float lockoutLeft;

        public Backfire(Transform car, float length, float front, float width)
        {
            carRoot = car;
            // The nose is at `front` in the car's frame and the tail is `length` behind it.
            float rearZ = front - length - TipBack;
            float x = TipSpread * width;
            var local = new[]
            {
                new Vector3(-x, PipeHeight, rearZ),
                new Vector3(x, PipeHeight, rearZ),
            };
            tips = new Transform[local.Length];
            systems = new ParticleSystem[local.Length];
            var material = FlameMaterial();
            for (int i = 0; i < local.Length; i++)
            {
                var go = new GameObject("Backfire tip " + i);
                go.transform.SetParent(car, false);
                go.transform.localPosition = local[i];
                tips[i] = go.transform;
                systems[i] = BuildSystem(go, material);
            }
        }

        /// <summary>
        /// Call once a frame from the player's update.
        /// <paramref name="upshift"/> is true on the frame the car changed up a gear.
        /// </summary>
        public void Tick(float throttle, float speed, float dt, bool upshift)
        {
            if (dt <= 0f) return;
            float liftRate = Mathf.Max(0f, (lastThrottle - throttle) / dt);
            lastThrottle = throttle;
            lockoutLeft -= dt;

            bool lift = liftRate > LiftRate && lockoutLeft <= 0f && speed > MinSpeed;
            // An upshift cuts the fuel with the foot still flat, and it is not under
            // the lift lockout: two events a moment apart should sound like two.
            bool shift = upshift && throttle > ShiftThrottle && speed > MinSpeed;
            if (lift || shift)
            {
                lockoutLeft = Lockout;
                Fire();
            }
        }

        void Fire()
        {
            // Back along the car: the game throws the flame 2 to 7 m behind the tip.
            Vector3 back = carRoot.TransformDirection(new Vector3(0f, 0.1f, -1f)).normalized;
            for (int i = 0; i < tips.Length; i++)
            {
                // Pop at 1.0 is the stock pipe; the same count as engine.ts.
                int n = Mathf.RoundToInt(Random.Range(3f, 7f) * 1.05f);
                for (int k = 0; k < n; k++)
                {
                    var ep = new ParticleSystem.EmitParams
                    {
                        position = tips[i].position + Random.insideUnitSphere * 0.06f,
                        velocity = back * Random.Range(2f, 5f) + Vector3.up * Random.Range(0.4f, 1.2f),
                        startLifetime = 0.2f,
                        startSize = Random.Range(0.16f, 0.28f),
                    };
                    systems[i].Emit(ep, 1);
                }
            }
        }

        static ParticleSystem BuildSystem(GameObject go, Material material)
        {
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

            var main = ps.main;
            main.loop = false;
            main.playOnAwake = false;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.maxParticles = 60;
            main.gravityModifier = 0.1f;
            main.startLifetime = 0.2f;
            // Pale yellow at the lip, deep red as it goes: the game's flame colours.
            var grad = new Gradient();
            grad.SetKeys(
                new[] { new GradientColorKey(new Color32(0xff, 0xd9, 0xa0, 255), 0f), new GradientColorKey(new Color32(0xff, 0x2a, 0x00, 255), 1f) },
                new[] { new GradientAlphaKey(0.9f, 0f), new GradientAlphaKey(0f, 1f) });
            main.startColor = new ParticleSystem.MinMaxGradient(grad);

            // It grows as it leaves the pipe (grow 2.2 in engine.ts).
            var size = ps.sizeOverLifetime;
            size.enabled = true;
            size.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 1f, 1f, 2.2f));

            var emission = ps.emission;
            emission.enabled = false;
            var shape = ps.shape;
            shape.enabled = false;

            var renderer = go.GetComponent<ParticleSystemRenderer>();
            renderer.renderMode = ParticleSystemRenderMode.Billboard;
            renderer.sharedMaterial = material;
            return ps;
        }

        // A soft round sprite in an additive material: flame is light, not smoke.
        static Material FlameMaterial()
        {
            var shader = Shader.Find("Legacy Shaders/Particles/Additive") ?? Shader.Find("Particles/Standard Unlit");
            var m = new Material(shader) { mainTexture = SoftDisc() };
            return m;
        }

        static Texture2D SoftDisc()
        {
            const int n = 32;
            var tex = new Texture2D(n, n, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[n * n];
            for (int y = 0; y < n; y++)
            {
                for (int x = 0; x < n; x++)
                {
                    float dx = (x + 0.5f) / n * 2f - 1f, dy = (y + 0.5f) / n * 2f - 1f;
                    float a = Mathf.Clamp01(1f - Mathf.Sqrt(dx * dx + dy * dy));
                    byte v = (byte)(a * a * 255f);
                    px[y * n + x] = new Color32(255, 255, 255, v);
                }
            }
            tex.SetPixels32(px);
            tex.Apply(false, true);
            return tex;
        }
    }
}
