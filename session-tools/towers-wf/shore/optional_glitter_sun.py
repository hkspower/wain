    if morning:
        # A low sun ahead of the camera and 20 degrees to its left, over the open sea, so its reflection
        # runs down the water towards the lens. The camera is only 14 m up: above about 12 degrees of
        # sun elevation the reflection falls below the bottom of the frame.
        sa, se = azr + math.radians(20.0), math.radians(9.0)
        so.rotation_euler = Vector((-math.sin(sa) * math.cos(se), math.cos(sa) * math.cos(se), math.sin(se))).to_track_quat("Z", "Y").to_euler()
