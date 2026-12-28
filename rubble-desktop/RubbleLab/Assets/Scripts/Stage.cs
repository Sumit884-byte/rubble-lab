// Sun, sky, air and lens: everything that makes the light behave like a real day.
using UnityEngine; using UnityEngine.Rendering; using UnityEngine.Rendering.HighDefinition;
public class Stage {
    public Camera cam; public HDAdditionalCameraData hd; Light sun; Volume vol; HDRISky sky; Fog fog; Exposure exp; ColorAdjustments col; DepthOfField dof; public string weather = "clear";
    T Add<T>() where T : VolumeComponent { var c = vol.profile.Add<T>(true); return c; }
    public Stage() {
        cam = new GameObject("Camera").AddComponent<Camera>(); cam.gameObject.AddComponent<AudioListener>(); hd = cam.gameObject.AddComponent<HDAdditionalCameraData>(); cam.nearClipPlane = .05f; cam.farClipPlane = 400; cam.fieldOfView = 42; hd.antialiasing = HDAdditionalCameraData.AntialiasingMode.TemporalAntialiasing; hd.TAAQuality = HDAdditionalCameraData.TAAQualityLevel.High; hd.taaSharpenStrength = .55f; hd.dithering = true; hd.allowDynamicResolution = true;
        var l = new GameObject("Sun"); l.AddHDLight(LightType.Directional); sun = l.GetComponent<Light>(); sun.lightUnit = LightUnit.Lux; cam.tag = "MainCamera"; var ld = l.GetComponent<HDAdditionalLightData>(); ld.EnableShadows(true); ld.SetShadowResolutionOverride(true); ld.SetShadowResolution(4096); ld.angularDiameter = .6f; ld.normalBias = 1.6f; ld.slopeBias = .9f; ld.useContactShadow.useOverride = true; ld.useContactShadow.@override = true;
        vol = new GameObject("Volume").AddComponent<Volume>(); vol.isGlobal = true; vol.priority = 10; vol.profile = ScriptableObject.CreateInstance<VolumeProfile>();
        var ve = Off(vol.profile.Add<VisualEnvironment>()); ve.skyType.Override((int)SkyType.HDRI); ve.skyAmbientMode.Override(SkyAmbientMode.Dynamic);
        sky = Off(vol.profile.Add<HDRISky>()); sky.hdriSky.Override(Resources.Load<Cubemap>("Tex/kloofendal_overcast_puresky_4k")); sky.skyIntensityMode.Override(SkyIntensityMode.Lux); sky.upperHemisphereLuxValue.Override(2.7f);
        fog = Off(vol.profile.Add<Fog>()); fog.enabled.Override(true); fog.enableVolumetricFog.Override(true); fog.colorMode.Override(FogColorMode.SkyColor); fog.baseHeight.Override(0); fog.maximumHeight.Override(16); fog.depthExtent.Override(48); fog.anisotropy.Override(.55f); fog.quality.Override(3); 
        exp = Off(vol.profile.Add<Exposure>()); exp.mode.Override(ExposureMode.Fixed);
        var gi = Off(vol.profile.Add<GlobalIllumination>()); gi.enable.Override(true); gi.quality.Override(2);
        var ao = Off(vol.profile.Add<ScreenSpaceAmbientOcclusion>()); ao.intensity.Override(1.1f); ao.radius.Override(1.4f); ao.directLightingStrength.Override(.2f); ao.quality.Override(2);
        var sr = Off(vol.profile.Add<ScreenSpaceReflection>()); sr.enabled.Override(true); sr.quality.Override(1);
        var sh = Off(vol.profile.Add<HDShadowSettings>()); sh.maxShadowDistance.Override(70); sh.cascadeShadowSplitCount.Override(4); sh.cascadeShadowSplit0.Override(.1f); sh.cascadeShadowSplit1.Override(.25f); sh.cascadeShadowSplit2.Override(.5f);
        var cs = Off(vol.profile.Add<ContactShadows>()); cs.enable.Override(true); cs.length.Override(.12f); cs.maxDistance.Override(40);
        var tm = Off(vol.profile.Add<Tonemapping>()); tm.mode.Override(TonemappingMode.ACES); col = Off(vol.profile.Add<ColorAdjustments>());
        var mb = Off(vol.profile.Add<MotionBlur>()); mb.intensity.Override(0); mb.cameraMotionBlur.Override(false); dof = Off(vol.profile.Add<DepthOfField>()); dof.focusMode.Override(DepthOfFieldMode.Off); dof.quality.Override(1); var bl = Off(vol.profile.Add<Bloom>()); bl.intensity.Override(.12f); bl.scatter.Override(.65f); var vg = Off(vol.profile.Add<Vignette>()); vg.intensity.Override(.2f); var fg = Off(vol.profile.Add<FilmGrain>()); fg.type.Override(FilmGrainLookup.Thin1); fg.intensity.Override(.16f); fg.response.Override(.8f);
        Weather("clear"); Debug.Log($"SUN {sun.type} {sun.intensity} {sun.lightUnit} shadows {sun.shadows}");
    }
    public void Focus(float d, bool on) { cam.aperture = 5.6f; dof.focusMode.Override(on ? DepthOfFieldMode.Manual : DepthOfFieldMode.Off); dof.nearFocusStart.Override(0); dof.nearFocusEnd.Override(Mathf.Max(0, d * .35f)); dof.farFocusStart.Override(d * 2.6f); dof.farFocusEnd.Override(d * 9 + 12); }
    public void Use<T>(bool on) where T : VolumeComponent { if (vol.profile.TryGet<T>(out var c)) c.active = on; }
    public void Shadows(bool on) => sun.GetComponent<HDAdditionalLightData>().EnableShadows(on);
    static T Off<T>(T c) where T : VolumeComponent { c.active = true; return c; }
    public void Weather(string w) { // sun lux, sky lux, exposure, how far you can see (m)
        weather = w; var (s, k, e, f, t, sat, turn) = w switch { "rain" => (1500f, 7000f, 11.9f, 90f, 6900f, -18f, 0f), "snow" => (4000f, 12000f, 12.9f, 85f, 7000f, -14f, 0f), "wind" => (30000f, 11000f, 13.5f, 75f, 5200f, -4f, 0f), "night" => (.9f, .35f, .2f, 120f, 8200f, -20f, 0f), "smoke" or "dust" => (9000f, 6000f, 12.4f, 28f, 4700f, -10f, 0f), "heat" => (62000f, 15000f, 14.4f, 260f, 5300f, 0f, 0f), _ => (52000f, 12000f, 14.0f, 170f, 5000f, 0f, 0f) };
        sun.transform.rotation = Quaternion.Euler(w == "heat" ? 55 : 31, 128, 0); sun.intensity = s; sun.useColorTemperature = true; sun.colorTemperature = t; sky.desiredLuxValue.Override(k); sky.rotation.Override(330); exp.fixedExposure.Override(e - 1.75f); fog.meanFreePath.Override(f); fog.albedo.Override(w is "wind" or "dust" ? new Color(.86f, .74f, .6f) : w == "smoke" ? new Color(.45f, .44f, .43f) : Color.white); col.saturation.Override(sat - 6); col.contrast.Override(8);
    }
}
