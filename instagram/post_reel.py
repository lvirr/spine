"""Upload a reel to Instagram via instagrapi.
Usage: IG_USERNAME=... IG_PASSWORD=... python3 post_reel.py <video.mp4> "<caption>"
First login creates settings JSON for 2FA/session reuse. Instagram account
itself must be created manually in the IG app (with 2FA); this only posts.
"""
import json
import os
import sys

from instagrapi import Client


def main() -> None:
    if len(sys.argv) < 3:
        print(__doc__)
        raise SystemExit(2)
    path, caption = sys.argv[1], sys.argv[2]
    username = os.environ["IG_USERNAME"]
    password = os.environ["IG_PASSWORD"]
    settings_path = os.path.join(os.path.dirname(__file__), f"{username}.json")

    cl = Client()
    if os.path.exists(settings_path):
        cl.load_settings(settings_path)
    cl.login(username, password)
    cl.dump_settings(settings_path)

    media = cl.clip_upload(path, caption=caption)
    print(json.dumps({"id": str(media.pk), "code": media.code}))


if __name__ == "__main__":
    main()
