"use client"

import React, { useState, useEffect } from "react"
import { NavMenu } from "@/components/ui/nav-menu"

// Admin interface - for managing content, users, and platform settings
export function AdminDashboard() {
  const [section, setSection] = useState<"users" | "content" | "settings">("users")
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)

  interface User {
    id: number
    email: string
    name: string
    role: "user" | "admin"
    completedLessons: number
    streakDays: number
  }

  // Initialize admin data
  useEffect(() => {
    // In production, fetch from API
    const mockUsers: User[] = [
      {
        id: 1,
        email: "teacher@example.com",
        name: "Admin User",
        role: "admin",
        completedLessons: 25,
        streakDays: 45,
      },
      {
        id: 2,
        email: "user1@example.com",
        name: "Sarah Chen",
        role: "user",
        completedLessons: 12,
        streakDays: 18,
      },
      {
        id: 3,
        email: "user2@example.com",
        name: "Mike Rodriguez",
        role: "user",
        completedLessons: 8,
        streakDays: 5,
      },
    ]
    setUsers(mockUsers)
    setLoading(false)
  }, [])

  const columns = [
    { accessorKey: "name", header: "Name", size: "150" },
    { accessorKey: "email", header: "Email", size: "200" },
    { accessorKey: "role", header: "Role", size: "100" },
    { accessorKey: "completedLessons", header: "Completed", size: "100" },
    { accessorKey: "streakDays", header: "Streak", size: "80" },
  ]

  if (loading) {
    return (
      <main className="min-h-screen p-8">
        <p>Loading admin dashboard...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 p-4 md:p-8">
      <NavMenu />

      <div className="max-w-7xl mx-auto">
        <section className="mb-6">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-4xl font-bold text-gray-900">
              Administration
            </h1>
            <span className="text-sm text-gray-500">Platform management</span>
          </div>
          <p className="text-gray-600">
            Manage users, content, and platform settings.
          </p>
        </section>

        <div className="bg-white rounded-lg p-6 shadow-md mb-6">
          <div className="flex gap-4 mb-4">
            <button
              onClick={() => setSection("users")}
              className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
                section === "users" ? "bg-primary-600 text-white" : "text-gray-500 hover:text-gray-900 bg-white border border-gray-300"
              }`}
            >
              Users ({users.length})
            </button>
            <button
              onClick={() => setSection("content")}
              className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
                section === "content" ? "bg-primary-600 text-white" : "text-gray-500 hover:text-gray-900 bg-white border border-gray-300"
              }`}
            >
              Content Management
            </button>
            <button
              onClick={() => setSection("settings")}
              className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
                section === "settings" ? "bg-primary-600 text-white" : "text-gray-500 hover:text-gray-900 bg-white border border-gray-300"
              }`}
            >
              Settings
            </button>
          </div>

          {/* Users Section */}
          {section === "users" && (
            <div>
              <h2 className="text-xl font-semibold text-gray-900 mb-4">User Management</h2>

              <div className="bg-white rounded-lg p-4 mb-4 shadow-sm">
                <h3 className="font-medium text-gray-900 mb-3">Add New User</h3>
                <form className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-gray-500 mb-1">Name</label>
                    <input
                      type="text"
                      className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      placeholder="User name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-500 mb-1">Email</label>
                    <input
                      type="email"
                      className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      placeholder="user@example.com"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm text-gray-500 mb-1">Role</label>
                    <div className="flex gap-4">
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="role"
                          value="user"
                          className="rounded border-gray-500"
                        />
                        User
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="role"
                          value="admin"
                          className="rounded border-gray-500"
                        />
                        Admin
                      </label>
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="col-span-2 mt-4 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
                  >
                    Add User
                  </button>
                </form>
              </div>

              <h3 className="font-medium text-gray-900 mb-3">Current Users</h3>
              <div className="overflow-x-auto">
                <table className="w-full rounded-lg border">
                  <thead>
                    <tr>
                      {columns.map((col) => (
                        <th key={col.accessorKey} className="p-3 text-left text-xs font-medium text-gray-500">
                          {col.header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.id} className="border-y border-gray-100">
                        {columns.map((col) => {
                          const value =
                            col.accessorKey === "role"
                              ? user.role === "admin"
                                ? "Admin"
                                : "User"
                              : user[col.accessorKey as keyof User]
                          return (
                            <td key={col.accessorKey} className="p-3 text-sm text-gray-600">
                              {value}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Content Management Section */}
          {section === "content" && (
            <div>
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Content Management</h2>
              <p className="text-gray-500 mb-4">
                Manage lesson content, categories, and educational materials.
              </p>
              <div className="grid grid-cols-1 gap-4">
                <div className="bg-white p-4 rounded-lg shadow-sm">
                  <h3 className="font-medium text-gray-900 mb-3">Add New Category</h3>
                  <form className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">Category Name</label>
                      <input
                        type="text"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        placeholder="e.g., Money & Finance"
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">Slug</label>
                      <input
                        type="text"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        placeholder="money-finance"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-sm text-gray-500 mb-1">Color (hex)</label>
                      <input
                        type="text"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        placeholder="#FF6B6B"
                      />
                    </div>
                    <button type="submit" className="col-span-2 mt-4 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors">
                      Add Category
                    </button>
                  </form>
                </div>
                <div className="bg-white p-4 rounded-lg shadow-sm">
                  <h3 className="font-medium text-gray-900 mb-3">Add New Lesson</h3>
                  <form className="space-y-4">
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">Lesson Title</label>
                      <input
                        type="text"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        placeholder="e.g., Understanding Credit Cards"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm text-gray-500 mb-1">Category</label>
                        <select className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500">
                          <option value="money-finance">Money & Finance</option>
                          <option value="work-careers">Work & Careers</option>
                          {/* ... other categories */}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm text-gray-500 mb-1">Difficulty</label>
                        <select className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500">
                          <option value="beginner">Beginner</option>
                          <option value="intermediate">Intermediate</option>
                          <option value="advanced">Advanced</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">Estimated Time (min)</label>
                      <input
                        type="number"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        placeholder="e.g., 20"
                      />
                    </div>
                    <button type="submit" className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors">
                      Add Lesson
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* Settings Section */}
          {section === "settings" && (
            <div>
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Platform Settings</h2>
              <div className="grid grid-cols-1 gap-4">
                <div className="bg-white p-4 rounded-lg shadow-sm">
                  <h3 className="font-medium text-gray-900 mb-3">General Settings</h3>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">
                        Site Title
                      </label>
                      <input
                        type="text"
                        value="Everyday Teacher"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        readOnly
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">
                        Support Email
                      </label>
                      <input
                        type="email"
                        value="support@everydayteacher.com"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">
                        Maintenance Mode
                      </label>
                      <select
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      >
                        <option value="off">Off</option>
                        <option value="on">On</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-lg shadow-sm">
                  <h3 className="font-medium text-gray-900 mb-3">AI Settings</h3>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">
                        Default Teaching Mode
                      </label>
                      <select
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      >
                        <option value="standard">Standard</option>
                        <option value="beginner">Beginner</option>
                        <option value="advanced">Advanced</option>
                        <option value="socratic">Socratic</option>
                        <option value="practical">Practical</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-500 mb-1">
                        AI Model
                      </label>
                      <input
                        type="text"
                        value="gpt-3.5-turbo"
                        className="w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        readOnly
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}