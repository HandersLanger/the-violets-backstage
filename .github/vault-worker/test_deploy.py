import base64
import unittest
from unittest.mock import patch
import deploy

OLD = {"id":"old","main_module":"worker.js","modules":[{"name":"worker.js","content_type":"application/javascript+module"}],
       "compatibility_date":"2025-01-01","bindings":[{"name":"DB","type":"d1","id":"db"},{"name":"VAULT","type":"r2_bucket","bucket_name":"bucket"}]}
class DeploymentTests(unittest.TestCase):
    def test_inherit_active_and_preserve_config(self):
        p = deploy.build_payload(OLD, "old", b"new")
        self.assertEqual(p["compatibility_date"], OLD["compatibility_date"])
        self.assertEqual(p["bindings"], [{"name":name,"type":"inherit","version_id":"old"} for name in ("DB","VAULT")])
        self.assertEqual(base64.b64decode(p["modules"][0]["content_base64"]), b"new")
    def test_no_deployment_if_missing_binding(self):
        with self.assertRaises(deploy.DeploymentError):
            deploy.build_payload({**OLD,"bindings":[]}, "old", b"new")
    def test_no_deployment_if_gradual(self):
        with patch.object(deploy,"api",return_value={"deployments":[{"versions":[{"percentage":50},{"percentage":50}]}]}):
            with self.assertRaises(deploy.DeploymentError):
                deploy.active()
    def test_rollback(self):
        with patch.object(deploy,"active",side_effect=["old","old","new"]), patch.object(deploy,"version",side_effect=[OLD,OLD]), patch.object(deploy,"api",return_value={"id":"new"}), patch.object(deploy,"get_status",return_value=(True,{"service":"The Violets Vault API","status":"online","version":"1.5"})), patch.object(deploy,"deploy") as publish, patch.object(deploy,"healthy",side_effect=[False,True]):
            with self.assertRaisesRegex(deploy.DeploymentError,"previous version restored"):
                deploy.run()
            self.assertEqual([x.args for x in publish.call_args_list],[("new",),("old",)])
    def test_no_deploy_when_candidate_bindings_differ(self):
        with patch.object(deploy,"active",return_value="old"), patch.object(deploy,"version",side_effect=[OLD,{**OLD,"bindings":[{**OLD["bindings"][0],"id":"other"},OLD["bindings"][1]]}]), patch.object(deploy,"api",return_value={"id":"new"}), patch.object(deploy,"get_status",return_value=(True,{"service":"The Violets Vault API","status":"online","version":"1.5"})), patch.object(deploy,"deploy") as publish:
            with self.assertRaises(deploy.DeploymentError):
                deploy.run()
            publish.assert_not_called()
if __name__ == "__main__":
    unittest.main()
