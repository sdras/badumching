"""Exercise the public scripts with a fake build and SSH server in a temporary folder."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1]
EMAIL = "test@example.org"
LINK = "https://example.org/auth/v1/verify?type=magiclink&token=example-test-token"


def executable(path, text):
    path.write_text("#!/bin/sh\nset -eu\n" + text)
    path.chmod(0o755)


class Install(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.repo = self.root / "test checkout"
        self.scripts = self.repo / "remarkable"
        self.scripts.mkdir(parents=True)
        (self.repo / "node_modules/@supabase/supabase-js").mkdir(parents=True)
        for name in ("deploy.sh", "install-on-tablet.sh", "Update-badumching.command",
                     "Sign-in-to-badumching.command", "manifest.json"):
            shutil.copy(SOURCE / name, self.scripts)
        self.env = self.repo / ".env.local"
        self.env.write_text("VITE_SUPABASE_URL=https://example.org\nVITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_example\n")
        self.data = self.root / ".local/share/badumching"
        self.data.parent.mkdir(parents=True)
        self.app = self.root / "xovi/exthome/appload/badumching"
        self.app.parent.mkdir(parents=True)
        executable(self.scripts / "build.sh", """
            dest=dist/badumching
            mkdir -p "$dest/backend"
            cp manifest.json "$dest/"
            cp "$FAKE/entry" "$dest/backend/"
            echo icon > "$dest/icon.png"
            echo resources > "$dest/resources.rcc"
            echo unrelated > "$dest/extra"
        """)
        executable(self.root / "entry", """
            case "$1" in
                --check-marker) test "$SCENARIO" != marker ;;
                --send-code) touch "$FAKE/requested" ;;
                --sign-in-stdin) IFS= read -r link; test "$link" = "$TEST_LINK"; touch "$FAKE/redeemed" ;;
                --check) test -f "$FAKE/redeemed"; echo "signed in  test@example.org" ;;
                *) exit 10 ;;
            esac
        """)
        executable(self.root / "ssh", """
            for command do
                case "$command" in *example-test-token*) exit 11 ;; esac
            done
            case "$command" in
                *'/home/root/'*) ;;
                *) exit 12 ;;
            esac
            cmd=$(printf '%s' "$command" | sed "s|/home/root/|$FAKE/|g")
            if [ "$SCENARIO" = truncate ]; then
                head -c 40 | /bin/sh -c "$cmd"
            else
                exec /bin/sh -c "$cmd"
            fi
        """)
        executable(self.root / "mv", """
            case "$1" in
                */new) if [ "$SCENARIO" = swap ]; then exit 13; fi ;;
                */config.json) if [ "$SCENARIO" = config ]; then exit 14; fi ;;
            esac
            exec /bin/mv "$@"
        """)

    def invoke(self, name, *args, scenario="", stdin="", success=True):
        env = dict(os.environ, FAKE=str(self.root), SCENARIO=scenario, TEST_LINK=LINK,
                   PATH=str(self.root) + os.pathsep + os.environ["PATH"])
        result = subprocess.run([str(self.scripts / name), *args], cwd=self.root, env=env, input=stdin,
                                text=True, capture_output=True, timeout=20)
        output = result.stdout + result.stderr
        self.assertNotIn("example-test-token", output)
        self.assertEqual(result.returncode == 0, success, output)
        return output

    def test_install_and_update_only_app_files(self):
        self.invoke("Update-badumching.command", success=False)
        self.invoke("deploy.sh", EMAIL)
        self.assertFalse((self.app / "extra").exists())
        self.assertFalse((self.app / "config.json").exists())
        config = self.data / "config.json"
        original = config.read_bytes()
        self.assertEqual(json.loads(original)["email"], EMAIL)
        self.assertEqual(config.stat().st_mode & 0o777, 0o600)
        for name in ("session.json", "planner-test.json", "claude-test.json"):
            (self.data / name).write_text("keep")
        (self.app / "old").touch()
        self.env.unlink()
        self.invoke("Update-badumching.command")
        self.assertTrue(list(self.data.parent.glob("badumching-update.*/previous/old")))
        self.assertFalse((self.app / "old").exists())
        self.assertEqual(config.read_bytes(), original)
        for name in ("session.json", "planner-test.json", "claude-test.json"):
            self.assertEqual((self.data / name).read_text(), "keep")

    def test_interrupted_updates_keep_the_previous_app(self):
        self.invoke("deploy.sh", EMAIL)
        (self.app / "old").touch()
        lock = self.data / "running.pid"
        lock.write_text(str(os.getpid()))
        self.assertIn("Close badumching", self.invoke("Update-badumching.command", success=False))
        lock.unlink()
        for scenario in ("truncate", "marker", "swap"):
            with self.subTest(scenario):
                self.invoke("Update-badumching.command", scenario=scenario, success=False)
                self.assertTrue((self.app / "old").is_file())
                self.assertFalse(list(self.data.parent.glob("badumching-update.*")))

    def test_failed_configuration_keeps_original_install(self):
        self.invoke("deploy.sh", EMAIL)
        (self.app / "old").touch()
        self.invoke("deploy.sh", "different@example.org", scenario="config", success=False)
        self.assertTrue((self.app / "old").exists())
        self.assertEqual(json.loads((self.data / "config.json").read_text())["email"], EMAIL)

    def test_secret_key_rejected(self):
        self.env.write_text(self.env.read_text().replace("sb_publishable_", "sb_secret_"))
        self.invoke("deploy.sh", EMAIL, success=False)
        self.assertFalse(self.data.exists())

    def test_link_is_hidden_and_only_sent_on_stdin(self):
        self.invoke("deploy.sh", EMAIL)
        helper = "Sign-in-to-badumching.command"
        self.invoke(helper, stdin="\nn\nrandom clipboard text\n", success=False)
        self.assertFalse((self.root / "redeemed").exists())
        self.invoke(helper, stdin="\ny\n" + LINK + "\n")
        self.assertTrue((self.root / "requested").is_file())
        self.assertTrue((self.root / "redeemed").is_file())


if __name__ == "__main__":
    unittest.main()
