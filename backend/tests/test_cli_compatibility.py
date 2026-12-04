import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

from app.api.dependencies import require_user
from app.core.errors import AppError
from app.db.models import AICLIConnection
from app.integrations import cli_compatibility
from app.main import app
from app.modules.ai import service
from app.modules.ai.schemas import ModelDiscoveryInput


class CompatibilityTests(unittest.TestCase):
    def test_changed_binary_same_version_and_restart(self):
        with TemporaryDirectory() as tmp:
            settings = SimpleNamespace(ai_cli_work_path=Path(tmp))
            with (
                patch.object(cli_compatibility, "Settings", return_value=settings),
                patch.object(cli_compatibility, "installed", return_value=("first", "1")) as binary,
                patch.object(cli_compatibility, "run_check", return_value="passed") as run,
            ):
                monitor = cli_compatibility.CompatibilityMonitor()
                monitor.check()
                self.assertEqual(monitor.report["status"], "passed")
                restarted = cli_compatibility.CompatibilityMonitor()
                restarted.check()
                self.assertEqual(restarted.report, monitor.report)
                self.assertEqual(run.call_count, 2)
                binary.return_value = ("second", "1")
                run.side_effect = ["passed", "timeout"]
                restarted.check()
                self.assertEqual(restarted.report["checks"]["cancel"], "timeout")
                self.assertEqual(restarted.report["status"], "failed")
                self.assertEqual(run.call_count, 4)

    def test_admin_only_report(self):
        monitor = SimpleNamespace(report={"status": "pending"})
        previous = getattr(app.state, "cli_compatibility", None)
        app.state.cli_compatibility = monitor
        actor = SimpleNamespace(platform_role="MEMBER")
        try:
            with patch.dict(app.dependency_overrides, {require_user: lambda: actor}):
                client = TestClient(app)
                path = "/api/ai-service/cli/compatibility"
                self.assertEqual(client.get(path).status_code, 403)
                actor.platform_role = "ADMIN"
                self.assertEqual(client.get(path).json(), monitor.report)
        finally:
            app.state.cli_compatibility = previous

    def test_cli_model_list_uses_cli_connection_and_checks_address(self):
        actor, db = SimpleNamespace(id=12), Mock()
        connection = SimpleNamespace(
            base_url="https://example.com", version=4, encrypted_key="test-ciphertext"
        )
        db.get.return_value = connection
        payload = ModelDiscoveryInput(
            base_url=connection.base_url, version=4, call_mode="CODEX_EXEC"
        )
        with (
            patch.object(service, "cipher") as cipher,
            patch.object(service.responses, "list_models", return_value=["m"]) as models,
        ):
            cipher.return_value.decrypt.return_value = b"test-only"
            self.assertEqual(service.discover_models(payload, actor, db), {"models": ["m"]})
            db.get.assert_called_once_with(AICLIConnection, actor.id, populate_existing=True)
            models.assert_called_once_with(connection.base_url, "test-only")
            with self.assertRaises(AppError):
                service.discover_models(
                    payload.model_copy(update={"base_url": "https://example.org"}), actor, db
                )
            self.assertEqual(models.call_count, 1)
