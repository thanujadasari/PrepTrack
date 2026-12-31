# Compiles every Java solution in src/content/solutions.json and runs the tests in Tests.java.txt.
# Needs a Java JDK. Run from the backend folder: python3 scripts/java/run.py
import json, os, re, subprocess, sys, tempfile
here = os.path.dirname(os.path.abspath(__file__))
solutions = json.load(open(os.path.join(here, '..', '..', 'src', 'content', 'solutions.json')))
parts = ["import java.util.*;", "class ListNode { int val; ListNode next; ListNode() {} ListNode(int v) { val = v; } }",
         "class TreeNode { int val; TreeNode left, right; TreeNode() {} TreeNode(int v) { val = v; } }",
         # LeetCode names two different classes Node; the tests give each its own name.
         "class RNode { int val; RNode next, random; RNode(int v) { val = v; } }",
         "class GNode { int val; List<GNode> neighbors = new ArrayList<>(); GNode(int v) { val = v; } }"]
NODE = {'copy-list-with-random-pointer': 'RNode', 'clone-graph': 'GNode'}
for key, code in solutions.items():
    if key in NODE: code = re.sub(r'\bNode\b', NODE[key], code)
    parts.append(code.replace("class Solution", "class S_" + re.sub(r'[^a-z0-9]', '_', key)))
parts.append("public class Main {\n" + open(os.path.join(here, 'Tests.java.txt')).read() + "\n}")
with tempfile.TemporaryDirectory() as d:
    open(os.path.join(d, 'Main.java'), 'w').write("\n".join(parts))
    subprocess.run(['javac', 'Main.java'], cwd=d, check=True)
    sys.exit(subprocess.run(['java', 'Main'], cwd=d).returncode)
