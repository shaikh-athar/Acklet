// client/apps/tool-compiler/tests/compiler-matrix.fixture.mjs
// Canonical deterministic test matrix for all 12 active Online Compiler languages.

export const SERVER_MATRIX = {
  java: [
    {
      category: 'hello',
      code: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hello, World!' }
    },
    {
      category: 'arithmetic',
      code: `public class Main {\n    public static void main(String[] args) {\n        System.out.println(7 / 2);\n        System.out.println(7.0 / 2.0);\n        System.out.println(17 % 5);\n        System.out.println(123456789L * 987654321L);\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '3\n3.5\n2\n121932631112635269' }
    },
    {
      category: 'strings',
      code: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("नमस्ते | 中文 | 🚀");\n        System.out.println("Line1\\nLine2");\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' }
    },
    {
      category: 'control_flow',
      code: `public class Main {\n    static long fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }\n    public static void main(String[] args) {\n        int sum = 0;\n        for (int i = 1; i <= 5; i++) sum += i;\n        System.out.println(sum);\n        System.out.println(fact(10));\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '15\n3628800' }
    },
    {
      category: 'collections',
      code: `import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        List<Integer> nums = new ArrayList<>(Arrays.asList(5, 2, 9, 1));\n        Collections.sort(nums);\n        Map<String, Integer> map = new TreeMap<>();\n        map.put("b", 2); map.put("a", 1);\n        Set<Integer> set = new TreeSet<>(Arrays.asList(3, 1, 2, 1));\n        System.out.println(nums);\n        System.out.println(map);\n        System.out.println(set);\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '[1, 2, 5, 9]\n{a=1, b=2}\n[1, 2, 3]' }
    },
    {
      category: 'functions_classes',
      code: `public class Main {\n    static class Person {\n        final String name;\n        Person(String name) { this.name = name; }\n        String greet() { return "Hi, " + name + "!"; }\n    }\n    public static void main(String[] args) {\n        System.out.println(new Person("Athar").greet());\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'error_handling',
      code: `public class Main {\n    public static void main(String[] args) {\n        try {\n            int x = 1 / 0;\n            System.out.println(x);\n        } catch (ArithmeticException e) {\n            System.out.println("Caught division by zero");\n        }\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Caught division by zero' }
    },
    {
      category: 'runtime_error',
      code: `public class Main {\n    public static void main(String[] args) {\n        int[] arr = new int[2];\n        System.out.println(arr[5]);\n    }\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'ArrayIndexOutOfBoundsException', errorLine: 4 }
    },
    {
      category: 'compile_error',
      code: `public class Main {\n    public static void main(String[] args) {\n        int x = "oops";\n        System.out.println(x);\n    }\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'incompatible types', errorLine: 3 }
    },
    {
      category: 'timeout',
      code: `public class Main {\n    public static void main(String[] args) {\n        while (true) {}\n    }\n}\n`,
      expect: { status: 'timeout' }
    },
    {
      category: 'stdin_athar',
      stdin: 'Athar\n',
      code: `import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String name = sc.hasNextLine() ? sc.nextLine().trim() : "";\n        System.out.println(name.isEmpty() ? "No stdin given" : "Hi, " + name + "!");\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'stdin_empty',
      stdin: '',
      code: `import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String name = sc.hasNextLine() ? sc.nextLine().trim() : "";\n        System.out.println(name.isEmpty() ? "No stdin given" : "Hi, " + name + "!");\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'No stdin given' }
    },
    {
      category: 'stderr_separation',
      code: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("OUT_LINE");\n        System.err.println("ERR_LINE");\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' }
    },
    {
      category: 'output_limit',
      code: `public class Main {\n    public static void main(String[] args) {\n        String chunk = "A".repeat(1024);\n        for (int i = 0; i < 80; i++) System.out.println(chunk);\n    }\n}\n`,
      expect: { status: 'output_limit' }
    },
    {
      category: 'exit_code',
      code: `public class Main {\n    public static void main(String[] args) {\n        System.exit(3);\n    }\n}\n`,
      expect: { status: 'error', exitCode: 3 }
    },
    {
      category: 'unicode_source',
      code: `// Comment with नमस्ते 中文 🚀\npublic class Main {\n    public static void main(String[] args) {\n        String msg = "Special: \\"quotes\\" & हिंदी";\n        System.out.println(msg);\n    }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Special: "quotes" & हिंदी' }
    }
  ],

  c: [
    {
      category: 'hello',
      code: `#include <stdio.h>\nint main(void) {\n    printf("Hello, World!\\n");\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hello, World!' }
    },
    {
      category: 'arithmetic',
      code: `#include <stdio.h>\nint main(void) {\n    printf("%d\\n%.1f\\n%d\\n%lld\\n", 7 / 2, 7.0 / 2.0, 17 % 5, 123456789LL * 987654321LL);\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '3\n3.5\n2\n121932631112635269' }
    },
    {
      category: 'strings',
      code: `#include <stdio.h>\nint main(void) {\n    printf("नमस्ते | 中文 | 🚀\\nLine1\\nLine2\\n");\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' }
    },
    {
      category: 'control_flow',
      code: `#include <stdio.h>\nlong long fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }\nint main(void) {\n    int sum = 0;\n    for (int i = 1; i <= 5; i++) sum += i;\n    printf("%d\\n%lld\\n", sum, fact(10));\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '15\n3628800' }
    },
    {
      category: 'collections',
      code: `#include <stdio.h>\n#include <stdlib.h>\nint cmp(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }\nint main(void) {\n    int arr[] = {5, 2, 9, 1};\n    qsort(arr, 4, sizeof(int), cmp);\n    printf("%d %d %d %d\\n", arr[0], arr[1], arr[2], arr[3]);\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '1 2 5 9' }
    },
    {
      category: 'functions_classes',
      code: `#include <stdio.h>\ntypedef struct { const char *name; } Person;\nvoid greet(Person p) { printf("Hi, %s!\\n", p.name); }\nint main(void) {\n    Person p = {"Athar"};\n    greet(p);\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'error_handling',
      code: `#include <stdio.h>\nint safe_div(int a, int b, int *ok) {\n    if (b == 0) { *ok = 0; return 0; }\n    *ok = 1; return a / b;\n}\nint main(void) {\n    int ok = 0;\n    safe_div(1, 0, &ok);\n    printf("%s\\n", ok ? "ok" : "Caught division by zero");\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Caught division by zero' }
    },
    {
      category: 'runtime_error',
      code: `#include <stdlib.h>\nint main(void) {\n    abort();\n    return 0;\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true }
    },
    {
      category: 'compile_error',
      code: `#include <stdio.h>\nint main(void) {\n    printf("%d\\n", unknown_var);\n    return 0;\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'undeclared', errorLine: 3 }
    },
    {
      category: 'timeout',
      code: `int main(void) {\n    while (1) {}\n    return 0;\n}\n`,
      expect: { status: 'timeout' }
    },
    {
      category: 'stdin_athar',
      stdin: 'Athar\n',
      code: `#include <stdio.h>\n#include <string.h>\nint main(void) {\n    char buf[128] = {0};\n    if (!fgets(buf, sizeof(buf), stdin)) { printf("No stdin given\\n"); return 0; }\n    buf[strcspn(buf, "\\r\\n")] = 0;\n    printf("%s%s%s\\n", buf[0] ? "Hi, " : "No stdin given", buf[0] ? buf : "", buf[0] ? "!" : "");\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'stdin_empty',
      stdin: '',
      code: `#include <stdio.h>\n#include <string.h>\nint main(void) {\n    char buf[128] = {0};\n    if (!fgets(buf, sizeof(buf), stdin)) { printf("No stdin given\\n"); return 0; }\n    buf[strcspn(buf, "\\r\\n")] = 0;\n    printf("%s%s%s\\n", buf[0] ? "Hi, " : "No stdin given", buf[0] ? buf : "", buf[0] ? "!" : "");\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'No stdin given' }
    },
    {
      category: 'stderr_separation',
      code: `#include <stdio.h>\nint main(void) {\n    printf("OUT_LINE\\n");\n    fprintf(stderr, "ERR_LINE\\n");\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' }
    },
    {
      category: 'output_limit',
      code: `#include <stdio.h>\nint main(void) {\n    for (int i = 0; i < 80000; i++) putchar('A');\n    return 0;\n}\n`,
      expect: { status: 'output_limit' }
    },
    {
      category: 'exit_code',
      code: `int main(void) { return 3; }\n`,
      expect: { status: 'error', exitCode: 3 }
    },
    {
      category: 'unicode_source',
      code: `// नमस्ते 中文 🚀\n#include <stdio.h>\nint main(void) {\n    printf("Special: \\"quotes\\" & हिंदी\\n");\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Special: "quotes" & हिंदी' }
    }
  ],

  cpp: [
    {
      category: 'hello',
      code: `#include <iostream>\nint main() {\n    std::cout << "Hello, World!" << std::endl;\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hello, World!' }
    },
    {
      category: 'arithmetic',
      code: `#include <iostream>\nint main() {\n    std::cout << (7 / 2) << "\\n" << (7.0 / 2.0) << "\\n" << (17 % 5) << "\\n" << (123456789LL * 987654321LL) << "\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '3\n3.5\n2\n121932631112635269' }
    },
    {
      category: 'strings',
      code: `#include <iostream>\nint main() {\n    std::cout << "नमस्ते | 中文 | 🚀\\nLine1\\nLine2\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' }
    },
    {
      category: 'control_flow',
      code: `#include <iostream>\nlong long fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }\nint main() {\n    int sum = 0;\n    for (int i = 1; i <= 5; i++) sum += i;\n    std::cout << sum << "\\n" << fact(10) << "\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '15\n3628800' }
    },
    {
      category: 'collections',
      code: `#include <iostream>\n#include <vector>\n#include <algorithm>\n#include <map>\nint main() {\n    std::vector<int> v{5, 2, 9, 1};\n    std::sort(v.begin(), v.end());\n    for (size_t i = 0; i < v.size(); i++) std::cout << v[i] << (i + 1 < v.size() ? " " : "\\n");\n    std::map<std::string, int> m{{"b", 2}, {"a", 1}};\n    std::cout << m["a"] << "," << m["b"] << "\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '1 2 5 9\n1,2' }
    },
    {
      category: 'functions_classes',
      code: `#include <iostream>\n#include <string>\nstruct Person {\n    std::string name;\n    std::string greet() const { return "Hi, " + name + "!"; }\n};\nint main() {\n    Person p{"Athar"};\n    std::cout << p.greet() << "\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'error_handling',
      code: `#include <iostream>\n#include <stdexcept>\nint main() {\n    try { throw std::runtime_error("boom"); }\n    catch (const std::exception& e) { std::cout << "Caught: " << e.what() << "\\n"; }\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Caught: boom' }
    },
    {
      category: 'runtime_error',
      code: `#include <stdexcept>\nint main() {\n    throw std::runtime_error("crash");\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'crash' }
    },
    {
      category: 'compile_error',
      code: `#include <iostream>\nint main() {\n    std::cout << missing_var << std::endl;\n    return 0;\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'was not declared', errorLine: 3 }
    },
    {
      category: 'timeout',
      code: `int main() {\n    while (true) {}\n    return 0;\n}\n`,
      expect: { status: 'timeout' }
    },
    {
      category: 'stdin_athar',
      stdin: 'Athar\n',
      code: `#include <iostream>\n#include <string>\nint main() {\n    std::string s;\n    if (!std::getline(std::cin, s) || s.empty()) std::cout << "No stdin given\\n";\n    else std::cout << "Hi, " << s << "!\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'stdin_empty',
      stdin: '',
      code: `#include <iostream>\n#include <string>\nint main() {\n    std::string s;\n    if (!std::getline(std::cin, s) || s.empty()) std::cout << "No stdin given\\n";\n    else std::cout << "Hi, " << s << "!\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'No stdin given' }
    },
    {
      category: 'stderr_separation',
      code: `#include <iostream>\nint main() {\n    std::cout << "OUT_LINE\\n";\n    std::cerr << "ERR_LINE\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' }
    },
    {
      category: 'output_limit',
      code: `#include <iostream>\n#include <string>\nint main() {\n    std::string s(1024, 'A');\n    for (int i = 0; i < 80; i++) std::cout << s << "\\n";\n    return 0;\n}\n`,
      expect: { status: 'output_limit' }
    },
    {
      category: 'exit_code',
      code: `int main() { return 3; }\n`,
      expect: { status: 'error', exitCode: 3 }
    },
    {
      category: 'unicode_source',
      code: `// नमस्ते 中文 🚀\n#include <iostream>\nint main() {\n    std::cout << "Special: \\"quotes\\" & हिंदी\\n";\n    return 0;\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Special: "quotes" & हिंदी' }
    }
  ],

  go: [
    {
      category: 'hello',
      code: `package main\nimport "fmt"\nfunc main() {\n    fmt.Println("Hello, World!")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hello, World!' }
    },
    {
      category: 'arithmetic',
      code: `package main\nimport "fmt"\nfunc main() {\n    fmt.Println(7 / 2)\n    fmt.Println(7.0 / 2.0)\n    fmt.Println(17 % 5)\n    fmt.Println(int64(123456789) * int64(987654321))\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '3\n3.5\n2\n121932631112635269' }
    },
    {
      category: 'strings',
      code: `package main\nimport "fmt"\nfunc main() {\n    fmt.Println("नमस्ते | 中文 | 🚀")\n    fmt.Println("Line1\\nLine2")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' }
    },
    {
      category: 'control_flow',
      code: `package main\nimport "fmt"\nfunc fact(n int64) int64 { if n <= 1 { return 1 }; return n * fact(n-1) }\nfunc main() {\n    sum := 0\n    for i := 1; i <= 5; i++ { sum += i }\n    fmt.Println(sum)\n    fmt.Println(fact(10))\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '15\n3628800' }
    },
    {
      category: 'collections',
      code: `package main\nimport (\n    "fmt"\n    "sort"\n)\nfunc main() {\n    s := []int{5, 2, 9, 1}\n    sort.Ints(s)\n    m := map[string]int{"a": 1, "b": 2}\n    fmt.Println(s)\n    fmt.Println(m["a"], m["b"])\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '[1 2 5 9]\n1 2' }
    },
    {
      category: 'functions_classes',
      code: `package main\nimport "fmt"\ntype Person struct { Name string }\nfunc (p Person) Greet() string { return "Hi, " + p.Name + "!" }\nfunc main() {\n    fmt.Println(Person{Name: "Athar"}.Greet())\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'error_handling',
      code: `package main\nimport "fmt"\nfunc main() {\n    defer func() {\n        if r := recover(); r != nil { fmt.Println("Recovered:", r) }\n    }()\n    panic("boom")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Recovered: boom' }
    },
    {
      category: 'runtime_error',
      code: `package main\nfunc main() {\n    panic("crash")\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'panic: crash', errorLine: 3 }
    },
    {
      category: 'compile_error',
      code: `package main\nimport "fmt"\nfunc main() {\n    var x int = "oops"\n    fmt.Println(x)\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'cannot use', errorLine: 4 }
    },
    {
      category: 'timeout',
      code: `package main\nfunc main() {\n    for {}\n}\n`,
      expect: { status: 'timeout' }
    },
    {
      category: 'stdin_athar',
      stdin: 'Athar\n',
      code: `package main\nimport (\n    "bufio"\n    "fmt"\n    "os"\n    "strings"\n)\nfunc main() {\n    r := bufio.NewReader(os.Stdin)\n    s, _ := r.ReadString('\\n')\n    s = strings.TrimSpace(s)\n    if s == "" { fmt.Println("No stdin given") } else { fmt.Println("Hi, " + s + "!") }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'stdin_empty',
      stdin: '',
      code: `package main\nimport (\n    "bufio"\n    "fmt"\n    "os"\n    "strings"\n)\nfunc main() {\n    r := bufio.NewReader(os.Stdin)\n    s, _ := r.ReadString('\\n')\n    s = strings.TrimSpace(s)\n    if s == "" { fmt.Println("No stdin given") } else { fmt.Println("Hi, " + s + "!") }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'No stdin given' }
    },
    {
      category: 'stderr_separation',
      code: `package main\nimport (\n    "fmt"\n    "os"\n)\nfunc main() {\n    fmt.Println("OUT_LINE")\n    fmt.Fprintln(os.Stderr, "ERR_LINE")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' }
    },
    {
      category: 'output_limit',
      code: `package main\nimport (\n    "fmt"\n    "strings"\n)\nfunc main() {\n    s := strings.Repeat("A", 1024)\n    for i := 0; i < 80; i++ { fmt.Println(s) }\n}\n`,
      expect: { status: 'output_limit' }
    },
    {
      category: 'exit_code',
      code: `package main\nimport "os"\nfunc main() { os.Exit(3) }\n`,
      expect: { status: 'error', exitCode: 3 }
    },
    {
      category: 'unicode_source',
      code: `// नमस्ते 中文 🚀\npackage main\nimport "fmt"\nfunc main() {\n    fmt.Println("Special: \\"quotes\\" & हिंदी")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Special: "quotes" & हिंदी' }
    }
  ],

  rust: [
    {
      category: 'hello',
      code: `fn main() {\n    println!("Hello, World!");\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hello, World!' }
    },
    {
      category: 'arithmetic',
      code: `fn main() {\n    println!("{}\\n{}\\n{}\\n{}", 7 / 2, 7.0_f64 / 2.0, 17 % 5, 123456789_i64 * 987654321_i64);\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '3\n3.5\n2\n121932631112635269' }
    },
    {
      category: 'strings',
      code: `fn main() {\n    println!("नमस्ते | 中文 | 🚀");\n    println!("Line1\\nLine2");\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' }
    },
    {
      category: 'control_flow',
      code: `fn fact(n: u64) -> u64 { if n <= 1 { 1 } else { n * fact(n - 1) } }\nfn main() {\n    let sum: i32 = (1..=5).sum();\n    println!("{}\\n{}", sum, fact(10));\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '15\n3628800' }
    },
    {
      category: 'collections',
      code: `use std::collections::BTreeMap;\nfn main() {\n    let mut v = vec![5, 2, 9, 1];\n    v.sort();\n    let mut m = BTreeMap::new();\n    m.insert("b", 2); m.insert("a", 1);\n    println!("{:?}", v);\n    println!("{},{}", m["a"], m["b"]);\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '[1, 2, 5, 9]\n1,2' }
    },
    {
      category: 'functions_classes',
      code: `struct Person { name: &'static str }\nimpl Person { fn greet(&self) -> String { format!("Hi, {}!", self.name) } }\nfn main() {\n    println!("{}", Person { name: "Athar" }.greet());\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'error_handling',
      code: `fn div(a: i32, b: i32) -> Result<i32, &'static str> {\n    if b == 0 { Err("division by zero") } else { Ok(a / b) }\n}\nfn main() {\n    match div(1, 0) { Ok(v) => println!("{}", v), Err(e) => println!("Caught: {}", e) }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Caught: division by zero' }
    },
    {
      category: 'runtime_error',
      code: `fn main() {\n    panic!("crash");\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'crash' }
    },
    {
      category: 'compile_error',
      code: `fn main() {\n    let x: i32 = "oops";\n    println!("{}", x);\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'mismatched types', errorLine: 2 }
    },
    {
      category: 'timeout',
      code: `fn main() {\n    loop {}\n}\n`,
      expect: { status: 'timeout' }
    },
    {
      category: 'stdin_athar',
      stdin: 'Athar\n',
      code: `use std::io::{self, Read};\nfn main() {\n    let mut s = String::new();\n    let _ = io::stdin().read_to_string(&mut s);\n    let name = s.trim();\n    if name.is_empty() { println!("No stdin given"); } else { println!("Hi, {}!", name); }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'stdin_empty',
      stdin: '',
      code: `use std::io::{self, Read};\nfn main() {\n    let mut s = String::new();\n    let _ = io::stdin().read_to_string(&mut s);\n    let name = s.trim();\n    if name.is_empty() { println!("No stdin given"); } else { println!("Hi, {}!", name); }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'No stdin given' }
    },
    {
      category: 'stderr_separation',
      code: `fn main() {\n    println!("OUT_LINE");\n    eprintln!("ERR_LINE");\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' }
    },
    {
      category: 'output_limit',
      code: `fn main() {\n    let s = "A".repeat(1024);\n    for _ in 0..80 { println!("{}", s); }\n}\n`,
      expect: { status: 'output_limit' }
    },
    {
      category: 'exit_code',
      code: `fn main() { std::process::exit(3); }\n`,
      expect: { status: 'error', exitCode: 3 }
    },
    {
      category: 'unicode_source',
      code: `// नमस्ते 中文 🚀\nfn main() {\n    println!("Special: \\"quotes\\" & हिंदी");\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Special: "quotes" & हिंदी' }
    }
  ],

  kotlin: [
    {
      category: 'hello',
      code: `fun main() {\n    println("Hello, World!")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hello, World!' }
    },
    {
      category: 'arithmetic',
      code: `fun main() {\n    println(7 / 2)\n    println(7.0 / 2.0)\n    println(17 % 5)\n    println(123456789L * 987654321L)\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '3\n3.5\n2\n121932631112635269' }
    },
    {
      category: 'strings',
      code: `fun main() {\n    println("नमस्ते | 中文 | 🚀")\n    println("Line1\\nLine2")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' }
    },
    {
      category: 'control_flow',
      code: `fun fact(n: Long): Long = if (n <= 1) 1 else n * fact(n - 1)\nfun main() {\n    println((1..5).sum())\n    println(fact(10))\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '15\n3628800' }
    },
    {
      category: 'collections',
      code: `fun main() {\n    println(listOf(5, 2, 9, 1).sorted())\n    println(sortedMapOf("b" to 2, "a" to 1))\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: '[1, 2, 5, 9]\n{a=1, b=2}' }
    },
    {
      category: 'functions_classes',
      code: `data class Person(val name: String) { fun greet() = "Hi, $name!" }\nfun main() {\n    println(Person("Athar").greet())\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'error_handling',
      code: `fun main() {\n    try { println(1 / 0) } catch (e: ArithmeticException) { println("Caught division by zero") }\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Caught division by zero' }
    },
    {
      category: 'runtime_error',
      code: `fun main() {\n    val arr = intArrayOf(1, 2)\n    println(arr[5])\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'ArrayIndexOutOfBoundsException' }
    },
    {
      category: 'compile_error',
      code: `fun main() {\n    val x: Int = "oops"\n    println(x)\n}\n`,
      expect: { status: 'error', exitCodeNonZero: true, stderrContains: 'mismatch', errorLine: 2 }
    },
    {
      category: 'stdin_athar',
      stdin: 'Athar\n',
      code: `fun main() {\n    val name = readlnOrNull()?.trim().orEmpty()\n    println(if (name.isEmpty()) "No stdin given" else "Hi, $name!")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Hi, Athar!' }
    },
    {
      category: 'stdin_empty',
      stdin: '',
      code: `fun main() {\n    val name = readlnOrNull()?.trim().orEmpty()\n    println(if (name.isEmpty()) "No stdin given" else "Hi, $name!")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'No stdin given' }
    },
    {
      category: 'stderr_separation',
      code: `fun main() {\n    println("OUT_LINE")\n    System.err.println("ERR_LINE")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' }
    },
    {
      category: 'exit_code',
      code: `import kotlin.system.exitProcess\nfun main() { exitProcess(3) }\n`,
      expect: { status: 'error', exitCode: 3 }
    },
    {
      category: 'unicode_source',
      code: `// नमस्ते 中文 🚀\nfun main() {\n    println("Special: \\"quotes\\" & हिंदी")\n}\n`,
      expect: { status: 'ok', exitCode: 0, stdout: 'Special: "quotes" & हिंदी' }
    }
  ]
};

export const BROWSER_MATRIX = {
  javascript: [
    { category: 'hello', code: `console.log("Hello, World!");`, expect: { stdout: 'Hello, World!' } },
    { category: 'arithmetic', code: `console.log(Math.floor(7/2));\nconsole.log(7/2);\nconsole.log(17%5);\nconsole.log((123456789n * 987654321n).toString());`, expect: { stdout: '3\n3.5\n2\n121932631112635269' } },
    { category: 'strings', code: `console.log("नमस्ते | 中文 | 🚀");\nconsole.log("Line1\\nLine2");`, expect: { stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' } },
    { category: 'control_flow', code: `function fact(n){ return n<=1?1:n*fact(n-1); }\nlet s=0; for(let i=1;i<=5;i++) s+=i;\nconsole.log(s);\nconsole.log(fact(10));`, expect: { stdout: '15\n3628800' } },
    { category: 'collections', code: `const a=[5,2,9,1].sort((x,y)=>x-y);\nconsole.log(JSON.stringify(a));`, expect: { stdout: '[1,2,5,9]' } },
    { category: 'functions_classes', code: `class Person { constructor(n){ this.n=n; } greet(){ return "Hi, "+this.n+"!"; } }\nconsole.log(new Person("Athar").greet());`, expect: { stdout: 'Hi, Athar!' } },
    { category: 'error_handling', code: `try { throw new Error("boom"); } catch(e) { console.log("Caught: "+e.message); }`, expect: { stdout: 'Caught: boom' } },
    { category: 'runtime_error', code: `const a = 1;\nconsole.log(undefVar);`, expect: { isError: true, stderrContains: 'undefVar', errorLine: 2 } },
    { category: 'stdin_athar', stdin: 'Athar', code: `const name = input().trim();\nconsole.log(name ? "Hi, " + name + "!" : "No stdin given");`, expect: { stdout: 'Hi, Athar!' } },
    { category: 'stdin_empty', stdin: '', code: `const name = input().trim();\nconsole.log(name ? "Hi, " + name + "!" : "No stdin given");`, expect: { stdout: 'No stdin given' } },
    { category: 'stderr_separation', code: `console.log("OUT_LINE");\nconsole.error("ERR_LINE");`, expect: { stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' } },
    { category: 'output_limit', code: `const s="A".repeat(1024);\nfor(let i=0;i<80;i++) console.log(s);`, expect: { stderrOrTruncated: true } },
    { category: 'timeout', code: `while(true){}`, expect: { isTimeout: true } },
    { category: 'unicode_source', code: `// नमस्ते 中文 🚀\nconsole.log('Special: "quotes" & हिंदी');`, expect: { stdout: 'Special: "quotes" & हिंदी' } }
  ],

  typescript: [
    { category: 'hello', code: `interface User { name: string; role: string; }\nconst greet = (u: User): string => \`Hello, \${u.name} (\${u.role})!\`;\nconsole.log(greet({ name: "World", role: "Developer" }));`, expect: { stdout: 'Hello, World (Developer)!', noDeprecation: true } },
    { category: 'arithmetic', code: `const a: number = 7;\nconsole.log(Math.floor(a / 2));\nconsole.log(a / 2);\nconsole.log(17 % 5);`, expect: { stdout: '3\n3.5\n2' } },
    { category: 'type_error', code: `const ok: number = 1;\nconst x: number = "a";\nconsole.log("SHOULD_NOT_RUN");`, expect: { isError: true, stderrContains: 'not assignable', errorLine: 2, stdoutExcludes: 'SHOULD_NOT_RUN' } },
    { category: 'unicode_source', code: `// नमस्ते 中文 🚀\nconst msg: string = "Special: \\"quotes\\" & हिंदी";\nconsole.log(msg);`, expect: { stdout: 'Special: "quotes" & हिंदी' } }
  ],

  python: [
    { category: 'hello', code: `print("Hello, World!")`, expect: { stdout: 'Hello, World!' } },
    { category: 'arithmetic', code: `print(7 // 2)\nprint(7 / 2)\nprint(17 % 5)\nprint(123456789 * 987654321)`, expect: { stdout: '3\n3.5\n2\n121932631112635269' } },
    { category: 'strings', code: `print("नमस्ते | 中文 | 🚀")\nprint("Line1\\nLine2")`, expect: { stdout: 'नमस्ते | 中文 | 🚀\nLine1\nLine2' } },
    { category: 'control_flow', code: `def fact(n):\n    return 1 if n <= 1 else n * fact(n - 1)\nprint(sum(range(1, 6)))\nprint(fact(10))`, expect: { stdout: '15\n3628800' } },
    { category: 'collections', code: `print(sorted([5, 2, 9, 1]))\nprint(sorted({"b": 2, "a": 1}.items()))`, expect: { stdout: "[1, 2, 5, 9]\n[('a', 1), ('b', 2)]" } },
    { category: 'functions_classes', code: `class Person:\n    def __init__(self, name): self.name = name\n    def greet(self): return f"Hi, {self.name}!"\nprint(Person("Athar").greet())`, expect: { stdout: 'Hi, Athar!' } },
    { category: 'error_handling', code: `try:\n    1 / 0\nexcept ZeroDivisionError:\n    print("Caught division by zero")`, expect: { stdout: 'Caught division by zero' } },
    { category: 'runtime_error', code: `x = 1\ny = undefined_var + 1`, expect: { isError: true, stderrContains: 'NameError', errorLine: 2 } },
    { category: 'syntax_error', code: `a = 1\nprint("missing bracket"`, expect: { isError: true, stderrContains: 'SyntaxError' } },
    { category: 'stdin_athar', stdin: 'Athar\n', code: `try:\n    name = input().strip()\n    print(f"Hi, {name}!" if name else "No stdin given")\nexcept EOFError:\n    print("No stdin given")`, expect: { stdout: 'Hi, Athar!' } },
    { category: 'stdin_empty', stdin: '', code: `try:\n    name = input().strip()\n    print(f"Hi, {name}!" if name else "No stdin given")\nexcept EOFError:\n    print("No stdin given")`, expect: { stdout: 'No stdin given' } },
    { category: 'stderr_separation', code: `import sys\nprint("OUT_LINE")\nprint("ERR_LINE", file=sys.stderr)`, expect: { stdout: 'OUT_LINE', stderrContains: 'ERR_LINE', stdoutExcludes: 'ERR_LINE' } },
    { category: 'output_limit', code: `print("A" * 80000)`, expect: { stderrOrTruncated: true } },
    { category: 'exit_code', code: `import sys\nsys.exit(3)`, expect: { isError: true } },
    { category: 'unicode_source', code: `# नमस्ते 中文 🚀\nprint('Special: "quotes" & हिंदी')`, expect: { stdout: 'Special: "quotes" & हिंदी' } }
  ],

  r: [
    { category: 'hello', code: `print("Hello")`, expect: { stdoutContains: 'Hello' } },
    { category: 'arithmetic', code: `x <- 1:5\nsum(x)`, expect: { stdoutContains: '15' } },
    { category: 'runtime_error', code: `a <- 1\nunknown_r_var + 1`, expect: { isError: true, stderrContains: 'not found' } }
  ],

  sql: [
    { category: 'query_table', code: `CREATE TABLE items (id INTEGER, name TEXT, score INTEGER);\nINSERT INTO items VALUES (1, 'Beta', 20), (2, 'Alpha', 30), (3, 'Gamma', 10);\nSELECT name, score FROM items WHERE score >= 20 ORDER BY score DESC;`, expect: { hasSqlTable: true, tableContains: ['Alpha', 'Beta'], tableExcludes: ['Gamma'] } },
    { category: 'syntax_error', code: `SELEC * FORM items;`, expect: { isError: true, stderrContains: 'syntax error' } }
  ],

  html: [
    { category: 'preview_and_sandbox', code: `<!doctype html><html><body><h1 id="t">Hello</h1><p id="p">waiting</p><script>document.getElementById('p').textContent = 'SCRIPT_OK'; try { const x = window.parent.document.body; document.getElementById('p').textContent = 'PARENT_LEAKED'; } catch (e) { document.getElementById('p').textContent = 'SCRIPT_OK_PARENT_BLOCKED'; }</script></body></html>`, expect: { hasIframe: true, iframeText: 'SCRIPT_OK_PARENT_BLOCKED', iframeExcludes: 'PARENT_LEAKED' } }
  ]
};
